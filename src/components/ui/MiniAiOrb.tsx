import type { FC } from "react";

/**
 * AI 消息头像：欢迎页「金色液态光核」的小号版本（约 22px）。
 * 保留原版短横眨眼笑脸，不做可爱化、不换形象。
 * 眨眼动画内联自包含，不依赖欢迎页注入的全局样式（欢迎页卸载后样式会消失）。
 */
export const MiniAiOrb: FC<{ className?: string }> = ({ className = "" }) => {
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <style>
        {
          "@keyframes zh-mini-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}"
        }
      </style>
      {/* 外圈淡金光环 */}
      <span className="absolute -inset-[2px] rounded-full border border-primary/25" />
      <span
        className="relative block rounded-full"
        style={{
          width: "22px",
          height: "22px",
          borderRadius: "50%",
          background:
            "radial-gradient(circle at 34% 28%, #fff6dc 0%, #f4c85c 24%, #d99a2b 50%, #8a5a12 76%, #35240a 100%)",
          boxShadow:
            "0 0 8px rgba(232,180,74,.4), inset 0 -2px 4px rgba(0,0,0,.45), inset 0 1px 3px rgba(255,240,200,.35)",
        }}
      >
        {/* 左上白色半透明高光点 */}
        <span
          className="absolute rounded-full"
          style={{
            left: "20%",
            top: "16%",
            width: "26%",
            height: "20%",
            background: "rgba(255,255,255,.55)",
            filter: "blur(.6px)",
          }}
        />
        {/* 两只短横眼睛 */}
        <span
          className="absolute rounded-full"
          style={{
            background: "#2a1b05",
            width: "16%",
            height: "2.5px",
            left: "25%",
            top: "52%",
            animation: "zh-mini-blink 5s infinite",
          }}
        />
        <span
          className="absolute rounded-full"
          style={{
            background: "#2a1b05",
            width: "16%",
            height: "2.5px",
            right: "25%",
            top: "52%",
            animation: "zh-mini-blink 5s infinite",
          }}
        />
      </span>
    </span>
  );
};

export default MiniAiOrb;
