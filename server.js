import express from 'express';
import multer from 'multer';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync } from 'fs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3001;

// ============ 配置加载 ============
let DEEPSEEK_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY;
let WECHAT_APP_ID, WECHAT_APP_SECRET;
const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
const JWT_SECRET = process.env.JWT_SECRET || 'your-jwt-secret-change-in-production';

// 加载 .env 文件
function loadEnv() {
  const envPath = join(__dirname, '.env');
  if (!existsSync(envPath)) return;
  const envContent = readFileSync(envPath, 'utf-8');
  envContent.split('\n').forEach(line => {
    const eqIndex = line.indexOf('=');
    if (eqIndex > 0) {
      const key = line.substring(0, eqIndex).trim();
      const value = line.substring(eqIndex + 1).trim();
      if (key && value && key !== 'your_api_key_here') {
        process.env[key] = value;
      }
    }
  });
  DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
  SUPABASE_URL = process.env.SUPABASE_URL;
  SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
  SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
  WECHAT_APP_ID = process.env.WECHAT_APP_ID;
  WECHAT_APP_SECRET = process.env.WECHAT_APP_SECRET;
}
loadEnv();

// ============ 中间件 ============
app.use(cors());
app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// Multer config
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }
});

// ============ Supabase 工具 ============
async function supabaseRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'apikey': SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_SERVICE_KEY || SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      ...options.headers
    }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Supabase Error');
  return data;
}

// ============ JWT 中间件 ============
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '请先登录' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
}

// ============ 公开接口 ============

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    supabaseConfigured: !!(SUPABASE_URL && SUPABASE_ANON_KEY),
    wechatConfigured: !!(WECHAT_APP_ID && WECHAT_APP_SECRET),
    deepseekConfigured: !!DEEPSEEK_API_KEY
  });
});

// 微信登录·获取二维码链接
app.get('/api/auth/wechat/qr', (req, res) => {
  if (!WECHAT_APP_ID) {
    return res.status(500).json({ error: '微信登录未配置' });
  }
  const redirectUri = encodeURIComponent(`${req.protocol}://${req.get('host')}/api/auth/wechat/callback`);
  const state = crypto.randomBytes(16).toString('hex');
  const qrUrl = `https://open.weixin.qq.com/connect/qrconnect?appid=${WECHAT_APP_ID}&redirect_uri=${redirectUri}&response_type=code&scope=snsapi_login&state=${state}#wechat_redirect`;
  res.json({ qrUrl, state });
});

// 微信登录·回调处理
app.get('/api/auth/wechat/callback', async (req, res) => {
  try {
    const { code, state } = req.query;
    if (!code) {
      return res.redirect('/?error=wechat_auth_failed');
    }

    // 用code换access_token
    const tokenUrl = `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${WECHAT_APP_ID}&secret=${WECHAT_APP_SECRET}&code=${code}&grant_type=authorization_code`;
    const tokenRes = await fetch(tokenUrl);
    const tokenData = await tokenRes.json();

    if (tokenData.errcode) {
      console.error('WeChat token error:', tokenData);
      return res.redirect('/?error=wechat_token_failed');
    }

    const { openid, unionid, access_token } = tokenData;

    // 获取用户信息
    const userInfoUrl = `https://api.weixin.qq.com/sns/userinfo?access_token=${access_token}&openid=${openid}`;
    const userInfoRes = await fetch(userInfoUrl);
    const userInfo = await userInfoRes.json();

    // 创建/更新用户
    let user;
    if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
      const { data: existingUser } = await supabaseRequest(
        `${SUPABASE_URL}/rest/v1/users?openid=eq.${openid}&select=*`
      ).catch(() => ({ data: null }));

      if (existingUser && existingUser.length > 0) {
        // 更新用户信息
        const { data: updated } = await supabaseRequest(
          `${SUPABASE_URL}/rest/v1/users?openid=eq.${openid}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              nickname: userInfo.nickname,
              avatar_url: userInfo.headimgurl
            })
          }
        );
        user = existingUser[0];
      } else {
        // 创建新用户
        const { data: newUser } = await supabaseRequest(
          `${SUPABASE_URL}/rest/v1/users`,
          {
            method: 'POST',
            body: JSON.stringify({
              openid,
              unionid: unionid || null,
              nickname: userInfo.nickname,
              avatar_url: userInfo.headimgurl,
              free_remain: 3,
              vip_expire_at: null,
              total_used: 0
            })
          }
        );
        user = newUser;
      }
    } else {
      // Demo模式：返回模拟用户
      user = {
        id: 'demo-user-id',
        openid,
        nickname: userInfo.nickname || '微信用户',
        avatar_url: userInfo.headimgurl || '',
        free_remain: 3,
        vip_expire_at: null,
        total_used: 0
      };
    }

    // 生成JWT
    const token = jwt.sign({
      id: user.id,
      openid,
      nickname: user.nickname
    }, JWT_SECRET, { expiresIn: '30d' });

    // 重定向回前端，带token
    res.redirect(`/?wechat_success=true&token=${token}`);

  } catch (err) {
    console.error('WeChat callback error:', err);
    res.redirect('/?error=auth_failed');
  }
});

// 验证token
app.get('/api/auth/verify', authMiddleware, async (req, res) => {
  try {
    let userData = { id: req.user.id, nickname: req.user.nickname, openid: req.user.openid };

    if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
      const { data: users } = await supabaseRequest(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${req.user.id}&select=*`
      );
      if (users && users.length > 0) {
        userData = users[0];
        // 检查VIP是否过期
        if (userData.vip_expire_at && new Date(userData.vip_expire_at) < new Date()) {
          userData.vip_active = false;
        } else {
          userData.vip_active = true;
        }
      }
    } else {
      userData.free_remain = 3;
      userData.vip_active = false;
    }

    res.json({ success: true, user: userData });
  } catch (err) {
    res.status(500).json({ error: '获取用户信息失败' });
  }
});

// 获取用户状态（需登录）
app.get('/api/user/status', authMiddleware, async (req, res) => {
  try {
    if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
      return res.json({
        free_remain: 3,
        vip_active: false,
        total_used: 0
      });
    }

    const { data: users } = await supabaseRequest(
      `${SUPABASE_URL}/rest/v1/users?id=eq.${req.user.id}&select=free_remain,vip_expire_at,total_used`
    );

    if (!users || users.length === 0) {
      return res.status(404).json({ error: '用户不存在' });
    }

    const user = users[0];
    const vipActive = user.vip_expire_at && new Date(user.vip_expire_at) > new Date();

    res.json({
      free_remain: user.free_remain,
      vip_active: vipActive,
      vip_expire_at: user.vip_expire_at,
      total_used: user.total_used
    });
  } catch (err) {
    console.error('Get user status error:', err);
    res.status(500).json({ error: '获取状态失败' });
  }
});

// 创建订单
app.post('/api/order/create', authMiddleware, async (req, res) => {
  try {
    const orderNo = `RS${Date.now()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
      return res.json({
        success: true,
        orderNo,
        message: 'Demo模式：订单创建成功'
      });
    }

    const { data: order } = await supabaseRequest(
      `${SUPABASE_URL}/rest/v1/orders`,
      {
        method: 'POST',
        body: JSON.stringify({
          user_id: req.user.id,
          order_no: orderNo,
          amount: 1000, // 10元 = 1000分
          credits: 3,
          status: 'pending'
        })
      }
    );

    res.json({ success: true, orderNo, orderId: order?.id });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: '创建订单失败' });
  }
});

// 获取支付二维码（微信Native支付）
app.post('/api/pay/native', authMiddleware, async (req, res) => {
  try {
    const { orderNo, totalFee = 1000 } = req.body; // totalFee单位是分

    if (!orderNo) {
      return res.status(400).json({ error: '缺少订单号' });
    }

    // TODO: 接入微信支付Native支付
    // 此处需要微信支付商户号和API密钥
    // 实际生产环境请替换为真实的微信支付接入

    // Demo模式：返回模拟二维码
    res.json({
      success: true,
      codeUrl: `http://qr.toprich.com/code?order=${orderNo}`, // 模拟支付链接
      orderNo,
      message: '请扫码支付'
    });
  } catch (err) {
    console.error('Pay error:', err);
    res.status(500).json({ error: '支付创建失败' });
  }
});

// 支付回调（微信支付回调）
app.post('/api/pay/callback', async (req, res) => {
  try {
    const { orderNo, transactionId } = req.body;

    if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
      return res.json({ success: true });
    }

    // 1. 更新订单状态
    await supabaseRequest(
      `${SUPABASE_URL}/rest/v1/orders?order_no=eq.${orderNo}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'paid',
          paid_at: new Date().toISOString()
        })
      }
    );

    // 2. 给用户加次数（通过云函数，这里简化为直接更新）
    // 注意：实际应该用云函数保证原子性
    const { data: orders } = await supabaseRequest(
      `${SUPABASE_URL}/rest/v1/orders?order_no=eq.${orderNo}&select=user_id,credits`
    );

    if (orders && orders.length > 0) {
      const { user_id, credits } = orders[0];
      await supabaseRequest(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${user_id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            // 会员用户：顺延过期时间
            // 普通用户：可以设计为购买VIP或直接加次数
          })
        }
      );
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Pay callback error:', err);
    res.status(500).json({ error: '回调处理失败' });
  }
});

// ============ 核心业务（需登录） ============

// 简历优化接口
app.post('/api/optimize', authMiddleware, upload.single('resumeFile'), async (req, res) => {
  try {
    const { jd, resumeText } = req.body;
    const file = req.file;
    const userId = req.user.id;

    // 1. 验证参数
    if (!jd) {
      return res.status(400).json({ error: '请提供目标岗位JD' });
    }

    let resumeContent = resumeText || '';
    if (file) {
      const fileType = file.mimetype;
      if (fileType.startsWith('image/')) {
        resumeContent = resumeContent || '[图片简历：' + file.originalname + ']';
      } else if (fileType === 'application/pdf') {
        resumeContent = resumeContent || '[PDF简历：' + file.originalname + ']';
      } else {
        resumeContent = resumeContent || '[文档简历：' + file.originalname + ']';
      }
    }

    if (!resumeContent || resumeContent.trim().length < 10) {
      return res.status(400).json({ error: '请提供简历内容或上传简历文件' });
    }

    // 2. 检查用户次数
    let user;
    let canUse = false;
    let usageType = 'free';

    if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
      const { data: users } = await supabaseRequest(
        `${SUPABASE_URL}/rest/v1/users?id=eq.${userId}&select=*`
      );

      if (!users || users.length === 0) {
        return res.status(404).json({ error: '用户不存在' });
      }
      user = users[0];

      // 检查VIP
      const vipActive = user.vip_expire_at && new Date(user.vip_expire_at) > new Date();

      if (vipActive) {
        canUse = true;
        usageType = 'vip';
      } else if (user.free_remain > 0) {
        canUse = true;
        usageType = 'free';
      } else {
        return res.status(403).json({
          error: '今日免费次数已用完',
          needPay: true,
          price: '10元/3次'
        });
      }
    } else {
      // Demo模式
      canUse = true;
      user = { id: userId, free_remain: 3 };
    }

    // 3. 调用DeepSeek
    let result;
    if (!DEEPSEEK_API_KEY) {
      result = generateMockResult(jd, resumeContent);
    } else {
      const response = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
        },
        body: JSON.stringify({
          model: DEEPSEEK_MODEL,
          messages: [
            { role: 'system', content: OPTIMIZE_PROMPT },
            { role: 'user', content: `## 目标岗位JD\n${jd}\n\n## 用户简历\n${resumeContent}` }
          ],
          temperature: 0.7
        })
      });

      if (!response.ok) {
        throw new Error('AI服务调用失败');
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;

      if (!content) {
        throw new Error('AI返回内容为空');
      }

      try {
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          result = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('无法解析AI返回结果');
        }
      } catch (parseError) {
        throw new Error('AI返回格式异常');
      }
    }

    // 4. 扣减次数并记录
    if (SUPABASE_URL && SUPABASE_SERVICE_KEY) {
      // 扣减免费次数
      if (usageType === 'free') {
        await supabaseRequest(
          `${SUPABASE_URL}/rest/v1/users?id=eq.${userId}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              free_remain: user.free_remain - 1,
              total_used: user.total_used + 1
            })
          }
        );
      } else {
        // VIP使用
        await supabaseRequest(
          `${SUPABASE_URL}/rest/v1/users?id=eq.${userId}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              total_used: user.total_used + 1
            })
          }
        );
      }

      // 记录使用日志
      await supabaseRequest(
        `${SUPABASE_URL}/rest/v1/usage_logs`,
        {
          method: 'POST',
          body: JSON.stringify({
            user_id: userId,
            usage_type: usageType,
            jd_preview: jd.substring(0, 100),
            success: true
          })
        }
      );
    }

    res.json({
      success: true,
      data: result,
      usageType,
      remaining: user.free_remain - 1
    });

  } catch (error) {
    console.error('Optimize error:', error);
    res.status(500).json({ error: error.message || '优化失败，请重试' });
  }
});

// 获取使用记录
app.get('/api/usage/logs', authMiddleware, async (req, res) => {
  try {
    if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
      return res.json({ logs: [] });
    }

    const { data: logs } = await supabaseRequest(
      `${SUPABASE_URL}/rest/v1/usage_logs?user_id=eq.${req.user.id}&order=created_at.desc&limit=20&select=*`
    );

    res.json({ logs: logs || [] });
  } catch (err) {
    res.status(500).json({ error: '获取记录失败' });
  }
});

// ============ 简历优化 Prompt ============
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

// Mock数据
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

// ============ 启动服务器 ============
app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════╗
║      简历智优化 v2.0 - AI简历优化工具      ║
╠════════════════════════════════════════════╣
║  服务地址: http://localhost:${PORT}            ║
║  状态配置:                                   ║
║    Supabase: ${SUPABASE_URL ? '✓ 已配置' : '✗ 未配置'}            ║
║    微信登录: ${WECHAT_APP_ID ? '✓ 已配置' : '✗ 未配置'}            ║
║    DeepSeek: ${DEEPSEEK_API_KEY ? '✓ 已配置' : '✗ 未配置'}            ║
╚════════════════════════════════════════════╝
  `);
});

export default app;
