import express from 'express';
import multer from 'multer';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files
app.use(express.static(join(__dirname, 'public')));

// Multer config for file upload
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Load environment variables
let DEEPEK_API_KEY = process.env.DEEPEK_API_KEY || 'sk-c457c9ad86b5480b98945d1dd728ec96';
let DEEPEK_BASE_URL = 'https://api.deepseek.com';
let DEEPEK_MODEL = process.env.DEEPEK_MODEL || 'deepseek-chat';

// Try to load from .env file if exists
try {
  const envPath = join(__dirname, '.env');
  const envContent = readFileSync(envPath, 'utf-8');
  envContent.split('\n').forEach(line => {
    const eqIndex = line.indexOf('=');
    if (eqIndex > 0) {
      const key = line.substring(0, eqIndex).trim();
      const value = line.substring(eqIndex + 1).trim();
      if (key && value) {
        process.env[key] = value;
      }
    }
  });
  DEEPEK_MODEL = process.env.DEEPEK_MODEL || 'deepseek-chat';
} catch (e) {
  console.log('No .env file found, using environment variables');
}

// Resume optimization prompt
const OPTIMIZE_PROMPT = `你是一个专业的简历优化专家。请根据目标岗位JD，帮助用户优化简历内容。

## 任务要求
1. 分析简历与JD的匹配度
2. 提取JD中的关键词
3. 优化简历内容，使其更贴合岗位要求
4. 提供具体的优化建议

## 输出格式
请严格按照以下JSON格式输出，不要包含任何其他内容：

{
  "score": 匹配度分数(0-100的数字),
  "keywords": ["关键词1", "关键词2", "关键词3", "关键词4", "关键词5"],
  "optimized": "优化后的完整简历内容（保持格式清晰）",
  "suggestions": ["建议1", "建议2", "建议3", "建议4", "建议5"]
}

## 注意事项
- score要基于简历与JD的匹配程度给出一个合理的分数
- keywords要提取JD中最重要的高频词
- optimized要保持简历结构清晰，语言专业简洁
- suggestions要给出具体可操作的优化建议
- 所有输出必须使用中文`;

// API endpoint
app.post('/api/optimize', upload.single('resumeFile'), async (req, res) => {
  try {
    const { jd, resumeText } = req.body;
    const file = req.file;

    if (!jd) {
      return res.status(400).json({ error: '请提供目标岗位JD' });
    }

    let resumeContent = resumeText || '';

    // If file is uploaded, use filename as indicator
    if (file) {
      const fileType = file.mimetype;
      if (fileType.startsWith('image/')) {
        resumeContent = resumeContent || '[用户上传了图片简历，请根据文件名提示：' + file.originalname + ']';
      } else if (fileType === 'application/pdf') {
        resumeContent = resumeContent || '[用户上传了PDF简历：' + file.originalname + ']';
      } else {
        resumeContent = resumeContent || '[用户上传了Word文档简历：' + file.originalname + ']';
      }
    }

    if (!resumeContent || resumeContent.trim().length < 10) {
      return res.status(400).json({ error: '请提供简历内容或上传简历文件' });
    }

    // Call DeepSeek API
    if (!DEEPEK_API_KEY) {
      // Demo mode - return mock data
      console.log('Demo mode: no API key configured');
      const mockResult = generateMockResult(jd, resumeContent);
      return res.json({ success: true, data: mockResult });
    }

    const response = await fetch(`${DEEPEK_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPEK_API_KEY}`
      },
      body: JSON.stringify({
        model: DEEPEK_MODEL,
        messages: [
          { role: 'system', content: OPTIMIZE_PROMPT },
          { role: 'user', content: `## 目标岗位JD\n${jd}\n\n## 用户简历\n${resumeContent}` }
        ],
        temperature: 0.7
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('DeepSeek API error:', response.status, errorText);
      throw new Error('AI服务调用失败');
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      throw new Error('AI返回内容为空');
    }

    // Parse JSON response
    let result;
    try {
      // Try to extract JSON from the response
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('无法解析AI返回结果');
      }
    } catch (parseError) {
      console.error('Parse error:', parseError, content);
      throw new Error('AI返回格式异常');
    }

    res.json({ success: true, data: result });

  } catch (error) {
    console.error('Optimize error:', error);
    res.status(500).json({ error: error.message || '优化失败，请重试' });
  }
});

// Mock data for demo
function generateMockResult(jd, resume) {
  const keywords = ['数据分析', 'Python', 'SQL', '团队协作', '项目管理'];
  const suggestions = [
    '建议在项目经历中量化成果，如提升效率30%',
    '增加与JD匹配的技术栈描述',
    '突出跨部门协调经验',
    '补充数据驱动的决策案例',
    '优化技能描述，使用行业术语'
  ];

  return {
    score: 72,
    keywords: keywords,
    optimized: `【优化后的简历框架示例】

姓名：XXX | 手机：XXX | 邮箱：XXX

【求职意向】
根据JD分析，建议突出以下方向...

【个人总结】
- X年数据分析相关经验
- 熟练使用Python/SQL进行数据处理
- 具备良好的跨部门协作能力
- 注重数据驱动的业务决策

【工作经历】
[建议优化每一段工作经历，使其与JD要求更匹配]

【项目经验】
[建议增加具体量化指标]

【技能证书】
[建议按优先级排列，与JD匹配度高的放前面]

---
💡 以上为简历优化框架，完整优化需要上传真实简历内容`,
    suggestions: suggestions
  };
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    apiKeyConfigured: !!DEEPEK_API_KEY,
    model: DEEPEK_MODEL 
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════╗
║    简历智优化 - AI简历优化工具             ║
╠════════════════════════════════════════════╣
║  服务地址: http://localhost:${PORT}            ║
║  API状态:   ${DEEPEK_API_KEY ? '✓ DeepSeek已配置' : '⚠ 请配置API Key'}  ║
║  当前模型:   ${DEEPEK_MODEL}          ║
╚════════════════════════════════════════════╝
  `);
});

export default app;
