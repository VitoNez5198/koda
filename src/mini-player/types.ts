import { MiniPlayerTrackSnapshot } from "../services/desktopBridge";

export interface MiniPlayerViewProps {
  track: MiniPlayerTrackSnapshot | null;
  isPlaying: boolean;
  audioLoading: boolean;
  progressPct: number;
  currentTimeSec: number;
  durationSec: number;
  queueOpen: boolean;
  onToggleQueue: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggleLike: () => void;
  onSeekRatio: (ratio: number) => void;
  onExpand: () => void;
  onHide: () => void;
}
