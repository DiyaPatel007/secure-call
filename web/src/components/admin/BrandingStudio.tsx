"use client";

import { useState } from "react";
import { Check, Loader2, Palette, Upload } from "lucide-react";
import type { ExtractedSwatch, ThemeTokens } from "@/db/schema";

type BrandingSettings = {
  name: string;
  shortName: string;
  platformTitle: string;
  tagline: string;
  primaryHex: string;
  accentHex: string;
  logoUrl: string | null;
  extractedSwatches: ExtractedSwatch[];
  lightTokens: ThemeTokens;
  darkTokens: ThemeTokens;
};

export function BrandingStudio({ initial }: { initial: BrandingSettings }) {
  const [settings, setSettings] = useState<BrandingSettings>(initial);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"light" | "dark">("dark");

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    const fd = new FormData();
    fd.append("logo", file);
    try {
      const res = await fetch("/api/admin/branding/logo", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.settings) {
        setSettings(data.settings);
        setMessage("Logo uploaded and OKLCH Light/Dark palettes extracted!");
      } else {
        setMessage(data.error ?? "Upload failed");
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/branding", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: settings.name,
          shortName: settings.shortName,
          platformTitle: settings.platformTitle,
          tagline: settings.tagline,
          primaryHex: settings.primaryHex,
          accentHex: settings.accentHex,
        }),
      });
      const data = await res.json();
      if (res.ok && data.settings) {
        setSettings(data.settings);
        setMessage("Branding saved.");
      } else {
        setMessage(data.error ?? "Save failed");
      }
    } finally {
      setSaving(false);
    }
  }

  const previewTokens = previewMode === "light" ? settings.lightTokens : settings.darkTokens;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form onSubmit={handleSave} className="space-y-6 rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">Institute Identity &amp; Logo</h2>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-tile px-3 py-1.5 text-xs font-medium text-ink hover:border-brand">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            <span>{uploading ? "Extracting..." : "Upload Logo"}</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
          </label>
        </div>

        {message && (
          <div className="rounded-lg border border-brand/30 bg-brand-soft px-3 py-2 text-xs text-brand-ink">
            {message}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Institute Name</label>
            <input
              type="text"
              value={settings.name}
              onChange={(e) => setSettings({ ...settings, name: e.target.value })}
              className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Short Name / Acronym</label>
            <input
              type="text"
              value={settings.shortName}
              onChange={(e) => setSettings({ ...settings, shortName: e.target.value })}
              className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Platform Title</label>
            <input
              type="text"
              value={settings.platformTitle}
              onChange={(e) => setSettings({ ...settings, platformTitle: e.target.value })}
              className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Tagline</label>
            <input
              type="text"
              value={settings.tagline}
              onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
              className="w-full rounded-lg border border-line bg-tile px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
        </div>

        {settings.extractedSwatches.length > 0 && (
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted">
              <Palette className="h-3.5 w-3.5" />
              <span>Extracted Logo Swatches (click to set Primary)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {settings.extractedSwatches.map((sw) => {
                const active = sw.hex.toLowerCase() === settings.primaryHex.toLowerCase();
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => setSettings({ ...settings, primaryHex: sw.hex })}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      active ? "border-brand bg-brand-soft" : "border-line bg-tile"
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-full border border-black/15"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span className="font-mono">{sw.hex}</span>
                    {active && <Check className="h-3 w-3 text-brand" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Primary Brand Hex</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.primaryHex}
                onChange={(e) => setSettings({ ...settings, primaryHex: e.target.value })}
                className="h-9 w-12 cursor-pointer rounded border border-line bg-tile p-0.5"
              />
              <input
                type="text"
                value={settings.primaryHex}
                onChange={(e) => setSettings({ ...settings, primaryHex: e.target.value })}
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 font-mono text-sm text-ink"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted">Accent Hex</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.accentHex}
                onChange={(e) => setSettings({ ...settings, accentHex: e.target.value })}
                className="h-9 w-12 cursor-pointer rounded border border-line bg-tile p-0.5"
              />
              <input
                type="text"
                value={settings.accentHex}
                onChange={(e) => setSettings({ ...settings, accentHex: e.target.value })}
                className="w-full rounded-lg border border-line bg-tile px-3 py-2 font-mono text-sm text-ink"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-brand hover:opacity-90 disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? "Saving..." : "Save Branding"}</span>
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">Live Theme Preview</h2>
          <div className="inline-flex rounded-lg border border-line bg-tile p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPreviewMode("light")}
              className={`rounded-md px-2.5 py-1 ${previewMode === "light" ? "bg-brand text-on-brand" : "text-muted"}`}
            >
              Light
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode("dark")}
              className={`rounded-md px-2.5 py-1 ${previewMode === "dark" ? "bg-brand text-on-brand" : "text-muted"}`}
            >
              Dark
            </button>
          </div>
        </div>

        <div
          className="rounded-xl border p-5 transition-colors"
          style={{
            backgroundColor: previewTokens.canvas,
            borderColor: previewTokens.line,
            color: previewTokens.ink,
          }}
        >
          <div
            className="mb-4 flex items-center justify-between rounded-lg border p-3"
            style={{ backgroundColor: previewTokens.surface, borderColor: previewTokens.line }}
          >
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-md text-xs font-bold"
                style={{ backgroundColor: previewTokens.brandSoft, color: previewTokens.brand }}
              >
                {settings.shortName}
              </div>
              <div>
                <div className="text-sm font-semibold">{settings.platformTitle}</div>
                <div className="text-xs" style={{ color: previewTokens.muted }}>
                  {settings.tagline}
                </div>
              </div>
            </div>
            <span
              className="rounded-md px-3 py-1 text-xs font-semibold"
              style={{ backgroundColor: previewTokens.brand, color: previewTokens.onBrand }}
            >
              Start Live Class
            </span>
          </div>

          <div
            className="rounded-lg border p-4"
            style={{ backgroundColor: previewTokens.tile, borderColor: previewTokens.line }}
          >
            <div className="text-sm font-medium">IT314 · Software Engineering</div>
            <p className="mt-1 text-xs" style={{ color: previewTokens.muted }}>
              Assignment 2 due tomorrow at 11:59 PM · 42/45 turned in
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
