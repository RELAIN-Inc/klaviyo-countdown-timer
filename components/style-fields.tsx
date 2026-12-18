"use client";

import {
  BUNDLED_FONTS, FIELDS, FONT_LIST, hardToSeeInDarkMode, MAX_LABEL_LENGTH, parseDraft, type BundledFont, type Style, type StyleDraft,
} from "@/lib/style";
import { Checkbox, ColorField, Field } from "./fields";

interface Props {
  draft: StyleDraft;
  /** Keys whose current input cannot be used. */
  invalid: (keyof Style)[];
  onChange: (patch: Partial<StyleDraft>) => void;
}

const UNITS = [
  { unit: "d", key: "labelDays", name: "Days", de: "Tage" },
  { unit: "h", key: "labelHours", name: "Hours", de: "Stunden" },
  { unit: "m", key: "labelMinutes", name: "Minutes", de: "Minuten" },
  { unit: "s", key: "labelSeconds", name: "Seconds", de: "Sekunden" },
] as const;

const WEIGHT_NAMES: Record<number, string> = { 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 900: "Black" };

/** Units, language and labels. A timer can change these apart from its design. */
export function ContentFields({ draft, invalid, onChange }: Props) {
  const error = (key: keyof Style) => invalid.includes(key) && FIELDS[key].help;
  const shown = UNITS.filter(({ unit }) => draft.units.includes(unit));
  return (
    <fieldset>
      <legend>Units and labels</legend>
      <div className="checks">
        {UNITS.map(({ unit, name }) => (
          <Checkbox
            key={unit} label={name} checked={draft.units.includes(unit)}
            onChange={(checked) =>
              onChange({ units: checked ? draft.units + unit : draft.units.replace(unit, "") })
            }
          />
        ))}
      </div>
      {error("units") ? (
        <p className="error" role="alert">{error("units")}</p>
      ) : shown.length < 4 && <p className="hint">A hidden unit counts toward the next smaller one, so 1 day becomes 24 hours.</p>}
      <div className="checks">
        <Checkbox label="Show labels" checked={draft.labels === "1"} onChange={(on) => onChange({ labels: on ? "1" : "0" })} />
      </div>
      <Field label="Language" hint="Also sets the language of the alt text.">
        <select value={draft.lang} onChange={(e) => onChange({ lang: e.target.value })}>
          <option value="en">English</option>
          <option value="de">German</option>
        </select>
      </Field>
      {draft.labels === "1" && (
        <div className="row">
          {shown.map(({ key, name, de }) => (
            <Field key={key} label={`Label for ${name.toLowerCase()}`} error={error(key)}>
              <input
                type="text" maxLength={MAX_LABEL_LENGTH} placeholder={draft.lang === "de" ? de : name}
                value={draft[key]} onChange={(e) => onChange({ [key]: e.target.value })}
              />
            </Field>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** Layout, colors, fonts and sizes. */
export function LookFields({ draft, invalid, onChange }: Props) {
  const error = (key: keyof Style) => invalid.includes(key) && FIELDS[key].help;
  const hasCards = draft.layout !== "plain";
  const isTransparent = draft.transparent === "1";
  const hardToSee = hardToSeeInDarkMode(parseDraft(draft).style);

  const number = (key: "radius" | "border" | "gap" | "padding" | "outerSpacing" | "digitSize" | "labelSize" | "width", label: string) => {
    const isAuto = (key === "digitSize" || key === "labelSize") && (draft[key] === "0" || draft[key] === "");
    return (
      <Field label={label} error={error(key)}>
        <input
          type="number" min={0} placeholder="Automatic" value={isAuto ? "" : draft[key]}
          onChange={(e) => onChange({ [key]: e.target.value })}
        />
      </Field>
    );
  };
  const color = (
    key: "bg" | "emailBg" | "cardColor" | "borderColor" | "digitColor" | "labelColor" | "separatorColor", label: string,
  ) => <ColorField label={label} value={draft[key]} error={error(key)} onChange={(value) => onChange({ [key]: value })} />;

  const font = (fontKey: "digitFont" | "labelFont", weightKey: "digitWeight" | "labelWeight", name: string) => {
    const choice = draft[fontKey];
    const weights: readonly number[] = choice === "custom" ? [] : FONT_LIST[choice as BundledFont].weights;
    return (
      <div className="row">
        <Field label={`${name} font`}>
          <select
            value={choice}
            onChange={(e) => {
              const next = e.target.value;
              const offered: readonly number[] = next === "custom" ? [] : FONT_LIST[next as BundledFont].weights;
              const keep = next === "custom" || offered.includes(Number(draft[weightKey]));
              onChange({ [fontKey]: next, ...(!keep && { [weightKey]: String(offered.at(-1)) }) });
            }}
          >
            {BUNDLED_FONTS.map((id) => <option key={id} value={id}>{FONT_LIST[id].name}</option>)}
            <option value="custom">Your own font</option>
          </select>
        </Field>
        {weights.length > 0 && (
          <Field label={`${name} weight`}>
            <select value={draft[weightKey]} onChange={(e) => onChange({ [weightKey]: e.target.value })}>
              {weights.map((weight) => <option key={weight} value={weight}>{WEIGHT_NAMES[weight]}</option>)}
            </select>
          </Field>
        )}
      </div>
    );
  };

  return (
    <>
      <fieldset>
        <legend>Layout</legend>
        <div className="row">
          <Field label="Frame">
            <select value={draft.layout} onChange={(e) => onChange({ layout: e.target.value })}>
              <option value="plain">No frame</option>
              <option value="card">One card around the timer</option>
              <option value="cards">One card per unit</option>
            </select>
          </Field>
          <Field label="Separator">
            <select value={draft.separator} onChange={(e) => onChange({ separator: e.target.value })}>
              <option value="colon">Colon</option>
              <option value="none">None</option>
            </select>
          </Field>
        </div>
        <div className="row">
          {number("gap", "Space between units")}
          {number("padding", "Inner spacing")}
          {number("outerSpacing", "Outer spacing")}
          {hasCards && number("radius", "Corner radius")}
          {hasCards && number("border", "Border width")}
        </div>
      </fieldset>

      <fieldset>
        <legend>Colors</legend>
        <div className="checks">
          <Checkbox
            label="Transparent background" checked={isTransparent}
            onChange={(on) => onChange({ transparent: on ? "1" : "0" })}
          />
        </div>
        {isTransparent ? (
          <>
            <p className="hint">The color of the email shows through around the timer, also when an app turns it dark.</p>
            <div className="row">
              <Field label="Edges">
                <select value={draft.edges} onChange={(e) => onChange({ edges: e.target.value })}>
                  <option value="sharp">Sharp (recommended)</option>
                  <option value="smooth">Smooth</option>
                </select>
              </Field>
              {draft.edges === "smooth" && color("emailBg", "Email background behind the timer")}
            </div>
            <p className="hint">
              {draft.edges === "smooth"
                ? "Smooth edges blend into this one color, so a light outline appears in dark mode."
                : "Sharp edges look clean on light and dark backgrounds, because a GIF has no half transparent pixels."}
            </p>
            {hardToSee.length > 0 && (
              <p className="notice">
                The {hardToSee.join(" and ")} can be hard to see in dark mode. Use lighter colors or put the timer on cards.
              </p>
            )}
          </>
        ) : (
          <p className="hint">The background color also fills the space next to the timer in wide emails.</p>
        )}
        <div className="row">
          {!isTransparent && color("bg", "Background")}
          {hasCards && color("cardColor", "Card")}
          {hasCards && draft.border !== "0" && color("borderColor", "Border")}
          {color("digitColor", "Numbers")}
          {draft.labels === "1" && color("labelColor", "Labels")}
          {draft.separator === "colon" && color("separatorColor", "Separator")}
        </div>
      </fieldset>

      <fieldset>
        <legend>Fonts</legend>
        {font("digitFont", "digitWeight", "Number")}
        {font("labelFont", "labelWeight", "Label")}
        {(draft.digitFont === "custom" || draft.labelFont === "custom") && (
          <Field
            label="Address of your font file" error={error("fontUrl")}
            hint="A public https link to a .ttf, .otf or .woff file of up to 2 MB. The license of your font must allow rendering on a server."
          >
            <input
              type="url" placeholder="https://" maxLength={500} value={draft.fontUrl}
              onChange={(e) => onChange({ fontUrl: e.target.value.trim() })}
            />
          </Field>
        )}
      </fieldset>

      <fieldset>
        <legend>Size in pixels</legend>
        <div className="row">
          {number("width", "Total width")}
          {number("digitSize", "Number size")}
          {number("labelSize", "Label size")}
        </div>
        <Field label="Image quality" hint="Double resolution looks sharp on phones and modern screens. The file is about twice as large.">
          <select value={draft.scale} onChange={(e) => onChange({ scale: e.target.value })}>
            <option value="1">Single resolution</option>
            <option value="2">Double resolution</option>
          </select>
        </Field>
      </fieldset>
    </>
  );
}
