import type { ReactNode, SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

function Svg({ size = 18, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const ArrowUpRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 17 17 7" />
    <path d="M8 7h9v9" />
  </Svg>
);

export const ArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 12h16" />
    <path d="m14 6 6 6-6 6" />
  </Svg>
);

export const ArrowLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 12H4" />
    <path d="m10 6-6 6 6 6" />
  </Svg>
);

export const ChevronDown = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);

export const ChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);

export const GitMerge = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6" cy="5" r="2.2" />
    <circle cx="6" cy="19" r="2.2" />
    <circle cx="18" cy="19" r="2.2" />
    <path d="M6 7.2v9.6" />
    <path d="M18 16.8c0-4.7-5.4-4.1-9.1-6.7" />
  </Svg>
);

export const GitBranch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6" cy="5" r="2.2" />
    <circle cx="6" cy="19" r="2.2" />
    <circle cx="18" cy="8" r="2.2" />
    <path d="M6 7.2v9.6" />
    <path d="M18 10.2c0 4.3-5.4 5.3-9.6 7.2" />
  </Svg>
);

export const GitCommit = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M2.5 12h6.3" />
    <path d="M15.2 12h6.3" />
  </Svg>
);

export const Terminal = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
    <path d="m7 9 3.2 3L7 15" />
    <path d="M12.5 15H17" />
  </Svg>
);

export const Check = (p: IconProps) => (
  <Svg {...p}>
    <path d="m4.5 12.5 4.6 4.6L19.5 6.8" />
  </Svg>
);

export const X = (p: IconProps) => (
  <Svg {...p}>
    <path d="m6 6 12 12" />
    <path d="M18 6 6 18" />
  </Svg>
);

export const Lock = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2" />
    <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
    <path d="M12 14.5v2.2" />
  </Svg>
);

export const AlertTriangle = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.8 21 19.5H3L12 3.8Z" />
    <path d="M12 9.5v4.4" />
    <path d="M12 16.8h.01" />
  </Svg>
);

export const Info = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 7.8h.01" />
  </Svg>
);

export const Clock = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 1.8" />
  </Svg>
);

export const Lightbulb = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 18h6" />
    <path d="M10 21h4" />
    <path d="M8.2 14.7A6 6 0 1 1 15.8 14.7c-.8.6-1.3 1.3-1.3 2.3h-5c0-1-.5-1.7-1.3-2.3Z" />
  </Svg>
);

export const RotateCcw = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 10a8 8 0 1 1 2.2 7.2" />
    <path d="M4 4.5V10h5.5" />
  </Svg>
);

export const Layers = (p: IconProps) => (
  <Svg {...p}>
    <path d="m12 3.5 9 4.7-9 4.7-9-4.7 9-4.7Z" />
    <path d="m3.5 12.2 8.5 4.4 8.5-4.4" />
    <path d="m3.5 16.2 8.5 4.3 8.5-4.3" />
  </Svg>
);

export const Copy = (p: IconProps) => (
  <Svg {...p}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
    <path d="M15.5 8.5v-2a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
  </Svg>
);

export const Shield = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.2 19 6v5.6c0 4.2-2.8 7.4-7 9.2-4.2-1.8-7-5-7-9.2V6l7-2.8Z" />
    <path d="m9 12.2 2.1 2.1 4-4.2" />
  </Svg>
);

export const FileText = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 3.5h8l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V5A1.5 1.5 0 0 1 6.5 3.5Z" />
    <path d="M14 3.5V8h4.5" />
    <path d="M8.5 12.5h7" />
    <path d="M8.5 16h5" />
  </Svg>
);

export const Compass = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m15.6 8.4-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z" />
  </Svg>
);

export const Target = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.8" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </Svg>
);

export const Flag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 21V4" />
    <path d="M5.5 4.5h11l-2.2 4 2.2 4h-11" />
  </Svg>
);

export const Dot = ({ size = 8, ...rest }: IconProps) => (
  <svg width={size} height={size} viewBox="0 0 8 8" aria-hidden="true" focusable="false" {...rest}>
    <circle cx="4" cy="4" r="3.2" fill="currentColor" />
  </svg>
);

export const CornerDownRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5v7a3 3 0 0 0 3 3h10" />
    <path d="m14 11 4 4-4 4" />
  </Svg>
);

/** 知识图谱：几个节点相互连线 */
export const GraphIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="6" cy="6.5" r="2.3" />
    <circle cx="18" cy="6.5" r="2.3" />
    <circle cx="12" cy="17.5" r="2.3" />
    <path d="M8.1 7.6 10.6 15.5" />
    <path d="M15.9 7.6 13.4 15.5" />
    <path d="M8.3 6.5h7.4" />
  </Svg>
);

/** 参数脑图：一个根节点分出三条支线 */
export const MindMapIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.5" y="9.5" width="6" height="5" rx="1.6" />
    <path d="M8.5 12h3.2c1.3 0 1.3-6 2.6-6h1.2" />
    <path d="M11.7 12h3.8" />
    <path d="M8.5 12h3.2c1.3 0 1.3 6 2.6 6h1.2" />
    <circle cx="17.8" cy="6" r="1.6" />
    <circle cx="17.8" cy="12" r="1.6" />
    <circle cx="17.8" cy="18" r="1.6" />
  </Svg>
);

/** 学习基础：摊开的书 */
export const BookOpen = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 6.5c-1.8-1.4-4.4-2-7.5-2v12.8c3.1 0 5.7.6 7.5 2 1.8-1.4 4.4-2 7.5-2V4.5c-3.1 0-5.7.6-7.5 2Z" />
    <path d="M12 6.5v12.8" />
  </Svg>
);

/** 学习路线：带站点的折线 */
export const RouteIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="5.5" cy="18.5" r="2.1" />
    <circle cx="18.5" cy="5.5" r="2.1" />
    <path d="M7.6 18.5h5.2a2.8 2.8 0 0 0 0-5.6h-1.6a2.8 2.8 0 0 1 0-5.6h4.9" />
  </Svg>
);
