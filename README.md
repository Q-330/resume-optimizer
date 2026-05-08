# 简历智优化 v2.0

AI简历优化工具 - 带用户系统、微信登录和云数据库

## 功能特性

- ✅ **微信扫码登录**：用户一键登录，无需注册
- ✅ **云数据库**：用户数据存储在Supabase
- ✅ **免费次数限制**：每天3次免费使用
- ✅ **付费系统**：10元/3次，微信支付
- ✅ **VIP会员**：可设置VIP用户享受无限次数
- ✅ **使用记录**：记录每次优化的历史

## 快速开始

### 1. 配置环境变量

复制 `.env.example` 为 `.env`，填入以下配置：

```bash
# DeepSeek API
DEEPEK_API_KEY=your_deepseek_api_key

# Supabase (https://supabase.com)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_KEY=your-service-key

# 微信登录 (https://open.weixin.qq.com)
WECHAT_APP_ID=wx1234567890abcdef
WECHAT_APP_SECRET=your-wechat-app-secret

# JWT密钥 (随机生成)
JWT_SECRET=your-random-secret-here
```

### 2. 设置Supabase数据库

1. 登录 [Supabase](https://supabase.com)
2. 创建新项目
3. 在 SQL Editor 中运行 `database/schema.sql`
4. 获取 URL 和密钥填入 .env

### 3. 配置微信登录

1. 登录 [微信公众平台](https://mp.weixin.qq.com)
2. 获取 AppID 和 AppSecret
3. 在开放平台设置授权回调域

### 4. 安装并运行

```bash
npm install
npm start
```

## 部署到 Vercel

```bash
# 设置环境变量
vercel env add DEEPEK_API_KEY
vercel env add SUPABASE_URL
vercel env add SUPABASE_ANON_KEY
vercel env add SUPABASE_SERVICE_KEY
vercel env add WECHAT_APP_ID
vercel env add WECHAT_APP_SECRET
vercel env add JWT_SECRET

# 部署
vercel --prod
```

## API 接口

| 接口 | 方法 | 说明 | 需登录 |
|------|------|------|--------|
| `/api/health` | GET | 健康检查 | ❌ |
| `/api/auth/wechat/qr` | GET | 获取微信登录二维码 | ❌ |
| `/api/auth/verify` | GET | 验证登录状态 | ✅ |
| `/api/user/status` | GET | 获取用户状态 | ✅ |
| `/api/optimize` | POST | 简历优化 | ✅ |
| `/api/order/create` | POST | 创建订单 | ✅ |
| `/api/pay/native` | POST | 获取支付二维码 | ✅ |

## 数据库结构

详见 `database/schema.sql`

### users 表
- `openid`: 微信openid
- `unionid`: 微信unionid
- `phone`: 手机号（可选）
- `nickname`: 昵称
- `avatar_url`: 头像URL
- `free_remain`: 免费剩余次数
- `vip_expire_at`: VIP过期时间
- `total_used`: 累计使用次数

### usage_logs 表
- 用户使用记录

### orders 表
- 订单记录

## 后续开发

- [ ] 接入微信支付 Native 支付
- [ ] 添加手机号登录
- [ ] 添加历史记录页面
- [ ] 添加VIP专属功能
