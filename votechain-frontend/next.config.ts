import type { NextConfig } from "next";

// GH Actions 会通过环境变量注入：
// - NEXT_PUBLIC_BASE_PATH 或 BASE_PATH
// 若仓库名为 <username>.github.io 则留空，否则为 /<repo>
const envBase = process.env.NEXT_PUBLIC_BASE_PATH || process.env.BASE_PATH || "";
const normalizedBase = envBase && envBase !== "/" ? envBase : "";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 允许静态导出用于 GitHub Pages
  output: "export",
  images: { unoptimized: true },
  // 对静态文件更友好的路径形式
  trailingSlash: true,
  // 自动基于环境变量设置 basePath/assetPrefix
  basePath: normalizedBase || undefined,
  assetPrefix: normalizedBase ? `${normalizedBase}/` : undefined,
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;






