import { useEffect, useRef, type ReactNode } from "react";
import {
  X,
  Dices,
  Fish,
  Waves,
  Soup,
  IceCreamBowl,
  CupSoda,
  Beer,
} from "lucide-react";
import type { Category } from "./model";
export const icons = {
  nigiri: Fish,
  roll: Waves,
  side: Soup,
  dessert: IceCreamBowl,
  soft: CupSoda,
  alcohol: Beer,
};
export function CategoryIcon({
  category,
  size = 20,
}: {
  category: Category;
  size?: number;
}) {
  const Icon = icons[category];
  return <Icon size={size} aria-hidden="true" />;
}
export function Brand() {
  return (
    <a className="brand" href="/" aria-label="無作為抽出寿司 ロビー">
      <span className="brandmark">
        <Dices size={25} />
      </span>
      <b>無作為抽出寿司</b>
      <span className="wordmark">SUSHI DRAW</span>
    </a>
  );
}
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialogbody">
        <div className="section-title">
          <h2>{title}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="閉じる">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export async function getData<T>(
  url: string,
  body?: object,
  headers?: Record<string, string>,
): Promise<T> {
  const response = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { headers },
  );
  if (response.status === 304) return undefined as T;
  if (!response.headers.get("Content-Type")?.includes("application/json"))
    throw new Error("接続を確認して画面を再読み込みしてください。");
  const result = await response.json();
  if (!response.ok)
    throw new Error(
      (result as { error?: string })?.error || "操作に失敗しました。",
    );
  return result as T;
}
export const localDate = (value: string) =>
  new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Tokyo",
  }).format(new Date(value));
export const message = (error: unknown) =>
  error instanceof Error ? error.message : "接続に失敗しました。";
