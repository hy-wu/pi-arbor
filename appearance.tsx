import React, { useState, useEffect } from "react";
import { saved } from "./library";
import { tr } from "./locale";

export function Appearance({
  changeLanguage,
  language,
}: {
  changeLanguage: (v: string) => void;
  language: string;
}) {
  const [scheme, setScheme] = saved("scheme", "dark");
  const [canvasScheme, setCanvasScheme] = saved("canvasScheme", "inherit");
  const [font, setFont] = saved("font", "system");
  const [size, setSize] = saved("readingSize", "default");
  const [palette, setPalette] = saved("palette", "jade");
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = language === "en" ? "en" : "zh-CN";
    root.style.colorScheme = scheme === "system" ? "light dark" : scheme;
    Object.assign(root.dataset, { font, palette, size, canvasScheme });
  }, [language, scheme, font, palette, size, canvasScheme]);
  function field(
    label: string,
    name: string,
    value: string,
    set: (v: string) => void,
    options: Record<string, string>,
  ) {
    return (
      <label>
        {label}
        <select name={name} value={value} onChange={(e) => set(e.target.value)}>
          {Object.entries(options).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <fieldset className="appearance">
      <legend>{tr("外观与语言", "Appearance and language")}</legend>
      <div className="fields">
        {field(tr("外观", "Theme"), "scheme", scheme, setScheme, {
          dark: tr("暗色", "Dark"),
          light: tr("亮色", "Light"),
          system: tr("跟随系统", "System"),
        })}
        {field(
          tr("画布明暗", "Canvas theme"),
          "canvasScheme",
          canvasScheme,
          setCanvasScheme,
          {
            inherit: tr("跟随界面", "Match interface"),
            light: tr("亮色", "Light"),
            dark: tr("暗色", "Dark"),
          },
        )}
        {field(
          tr("界面语言", "Language"),
          "language",
          language,
          changeLanguage,
          { zh: "简体中文", en: "English" },
        )}
        {field(tr("字体", "Font"), "font", font, setFont, {
          system: tr("系统默认", "System"),
          sans: tr("无衬线", "Sans serif"),
          serif: tr("衬线", "Serif"),
          mono: tr("等宽", "Monospace"),
        })}
        {field(tr("阅读字号", "Reading size"), "readingSize", size, setSize, {
          default: tr("默认", "Default"),
          "16": "16 px",
          "18": "18 px",
          "20": "20 px",
        })}
      </div>
      <div className="swatches">
        {tr("主题色", "Accent")}
        {Object.entries({
          jade: tr("青玉", "Jade"),
          blue: tr("海蓝", "Ocean"),
          iris: tr("鸢尾", "Iris"),
          rose: tr("玫瑰", "Rose"),
          mono: tr("黑白", "Black and white"),
          amber: tr("琥珀", "Amber"),
        }).map(([k, v]) => (
          <label key={k} data-palette={k} title={v}>
            <input
              type="radio"
              name="palette"
              aria-label={v}
              value={k}
              checked={palette === k}
              onChange={() => setPalette(k)}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Location({ api, refresh }: { api: any; refresh: () => void }) {
  const host = window as any;
  const [location, set] = useState(host.arborSettings.location);
  const [error, fail] = useState("");
  function apply(result: any) {
    if (!result) return;
    set(result);
    refresh();
  }
  useEffect(() => {
    if (!api) return;
    const receive = (e: MessageEvent) => {
      if (e.data?.locationError) fail(e.data.locationError);
      if (e.data?.locationResult) apply(e.data.locationResult);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  });
  async function choose(reset: boolean) {
    fail("");
    try {
      if (api) api.postMessage({ type: "location", reset });
      else apply(await host.arbor.location(reset));
    } catch (err) {
      fail(String(err));
    }
  }
  return (
    <details className="location">
      <summary>
        {tr("本机 Pi 会话目录", "Local Pi session folder")} ·{" "}
        {location?.custom ? tr("自定义", "Custom") : tr("自动", "Automatic")}
      </summary>
      <code>{location?.root}</code>
      <small>
        {tr(
          "只选择存放 Pi 会话的目录。将递归读取 JSONL，影响本机浏览与分支。",
          "Choose a Pi sessions folder only. Local browsing and branching use its JSONL files recursively.",
        )}
      </small>
      <button onClick={() => choose(false)}>
        {tr("选择目录…", "Choose folder…")}
      </button>
      {location?.custom && (
        <button onClick={() => choose(true)}>
          {tr("恢复自动", "Reset to automatic")}
        </button>
      )}
      {error && <div role="alert">{error}</div>}
    </details>
  );
}
