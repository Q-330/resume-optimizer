#!/bin/bash
# 简历智优化 - 启动脚本

echo "正在安装依赖..."
npm install

echo "启动服务..."
echo ""
echo "请确保已配置 .env 文件中的 DOUBAO_API_KEY"
echo "没有配置将使用演示模式"
echo ""

node server.js
