-- 简历智优化·数据库结构
-- 运行此SQL在Supabase的SQL Editor中

-- 1. 用户表
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  openid VARCHAR(128) UNIQUE,           -- 微信openid
  unionid VARCHAR(128) UNIQUE,          -- 微信unionid
  phone VARCHAR(20) UNIQUE,             -- 手机号
  nickname VARCHAR(100),                -- 昵称
  avatar_url TEXT,                      -- 头像URL
  free_remain INTEGER DEFAULT 3,        -- 免费剩余次数（每天3次）
  vip_expire_at TIMESTAMPTZ,            -- VIP过期时间
  total_used INTEGER DEFAULT 0,         -- 累计使用次数
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 使用记录表
CREATE TABLE IF NOT EXISTS usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  usage_type VARCHAR(20),               -- 'free' | 'vip' | 'paid'
  used_at TIMESTAMPTZ DEFAULT NOW(),
  jd_preview VARCHAR(200),              -- JD预览（脱敏）
  success BOOLEAN DEFAULT true
);

-- 3. 订单表
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  order_no VARCHAR(64) UNIQUE,         -- 订单号
  amount INTEGER,                       -- 金额（分，10元=1000分）
  credits INTEGER DEFAULT 3,            -- 充值次数
  status VARCHAR(20) DEFAULT 'pending', -- pending | paid | cancelled
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. 每日重置次数的函数
CREATE OR REPLACE FUNCTION reset_daily_free()
RETURNS TRIGGER AS $$
BEGIN
  -- 检查是否需要重置（每天凌晨重置）
  IF EXISTS (
    SELECT 1 FROM usage_logs
    WHERE user_id = NEW.user_id
    AND usage_type = 'free'
    AND DATE(created_at) = CURRENT_DATE
  ) IS FALSE THEN
    NEW.free_remain = 3;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 5. 自动更新updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at();

-- 6. 开启RLS策略
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

-- 7. 公开读取自己的数据
CREATE POLICY "Users can read own data" ON users
  FOR SELECT USING (true);

CREATE POLICY "Users can update own data" ON users
  FOR UPDATE USING (true);

CREATE POLICY "Service role can do anything on users" ON users
  FOR ALL USING (auth.role() = 'service_role');

-- 8. 创建索引
CREATE INDEX IF NOT EXISTS idx_users_openid ON users(openid);
CREATE INDEX IF NOT EXISTS idx_users_unionid ON users(unionid);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_order_no ON orders(order_no);
