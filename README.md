# AI简历优化工具 - MVP开发计划

## 1. 项目概述
- **项目名称**：简历智优化
- **核心功能**：输入岗位JD和简历，自动优化简历内容
- **目标用户**：求职者（移动端为主）
- **技术栈**：Node.js + Express + 豆包API + 移动端H5

## 2. 技术方案

### 前端
- 原生HTML/CSS/JS（轻量级，无需框架）
- 移动端优先设计（响应式）
- 支持简历文本粘贴 + 图片/PDF上传

### 后端
- Node.js + Express
- 文件上传处理（multer）
- 豆包API调用

### API设计
```
POST /api/optimize
Body: {
  jd: string,        // 岗位JD
  resume: string,    // 简历文本（如果是粘贴）
  file?: file        // 简历文件（图片/PDF）
}
Response: {
  success: boolean,
  data: {
    optimized: string,      // 优化后的简历
    score: number,           // 匹配度评分
    keywords: string[],      // JD关键词
    suggestions: string[]    // 优化建议
  }
}
```

## 3. 部署方案
- Railway（星光已熟悉）
- 域名待定

## 4. 商业模式
- 免费试用：3次/天
- 会员订阅：29元/月（无限次使用）
