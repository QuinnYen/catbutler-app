import type { ReactNode } from "react";

interface IconProps {
  size?: number;
}

function Svg({ size = 20, children, fill }: IconProps & { children: ReactNode; fill?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 5 5" />
    </Svg>
  );
}

export function MoreIcon(props: IconProps) {
  return (
    <svg width={props.size ?? 20} height={props.size ?? 20} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2.3" />
      <circle cx="12" cy="12" r="2.3" />
      <circle cx="19" cy="12" r="2.3" />
    </svg>
  );
}

/** 拖曳把手（三槓）。 */
export function GripIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Svg>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Svg size={props.size ?? 18}>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </Svg>
  );
}

export function SortIcon(props: IconProps) {
  return (
    <Svg size={props.size ?? 18}>
      <path d="M8 4v16m0 0-4-4m4 4 4-4M16 20V4m0 0-4 4m4-4 4 4" />
    </Svg>
  );
}

export function BroomIcon(props: IconProps) {
  return (
    <Svg size={props.size ?? 18}>
      <path d="m5 13 6 6M3 21l5-3M14 4l6 6-8 8-6-6z" />
    </Svg>
  );
}
