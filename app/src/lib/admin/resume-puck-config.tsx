// resume-puck-config.tsx —— the Puck Config for the résumé editor: the fixed section components the
// owner arranges (Header / Summary / Experience / Education / SkillSet / Social / Custom) plus the
// whole-résumé settings on root. Each component's fields edit one ResumeContent section; its render
// is a readable on-canvas view (the exact PDF look stays in the typst preview pane). See
// docs/design/resume-composer-puck.md (Q0). Field labels ARE UI copy (the owner reads them in the
// editor panel): resumeConfigFor(L) takes a translator, and the editor builds its config with t from
// adminJobs.resumeEditor (P-i18n). Render text comes from props: it is the résumé document itself,
// which keeps its own words.

'use client';

import { useId, useMemo, type CSSProperties, type ReactElement } from 'react';
import { useTranslations } from 'next-intl';
import type { ComponentConfig, Config, Metadata } from '@measured/puck';

import { QRCode } from '@/components/admin/atoms/QRCode';
import { PagedPaper } from '@/components/admin/resume-page/PagedPaper';
import { CodeSearchField } from '@/components/admin/CodeSearchField';
import { SelectField } from '@/components/atoms/SelectField';
import { useComposerCodeControl } from '@/lib/admin/composer-code-context';
import { paperOf, paperSpec, type PaperSize } from '@/lib/admin/resume-pages';
import { cssVars } from '@/lib/ui/css-vars';

// resumeMeta —— the render-time context passed via Puck `metadata` (NOT résumé content, so it's the
// same config for editor + print). qrURL: the real per-application QR to draw (empty in the editor →
// a placeholder card). print: true when rendering for the PDF (a flowing page, not the editor's
// sheet-on-a-desk). Read defensively — metadata is an open Record.
// metadata is absent in the editor (<Puck> passes none) and present only when printing (<Render
// metadata={...}>), so read it optionally — an over-eager `puck.metadata['x']` would throw and blank
// the whole editor canvas.
function metaQR(puck: { metadata?: Metadata }): string {
  const v: unknown = puck.metadata?.['qrURL'];
  return typeof v === 'string' ? v : '';
}
function metaPrint(puck: { metadata?: Metadata }): boolean {
  return puck.metadata?.['print'] === true;
}

// paperStyle —— the whole-résumé root knobs, applied as CSS variables on the paper element so every
// descendant follows: the owner's accent colour overrides `--color-accent` (section heads, the
// company name, the QR frame), and `--resume-scale` multiplies every font size (the sizes are written
// `text-[calc(Npx*var(--resume-scale))]`). Empty accent keeps the theme default; scale defaults to 1.
function paperStyle(accent: string, fontScale: number): CSSProperties {
  const base: Record<`--${string}`, string> = { '--resume-scale': String(fontScale) };
  return cssVars(filled(accent) ? { ...base, '--color-accent': accent } : base);
}

// pageMarginVar —— the printed page's top/bottom margin for the owner's paper (print.css pads every
// page with it), the physical twin of the 6.5%-of-width margin the editor's sheets use.
function pageMarginVar(paperSize: string): CSSProperties {
  return cssVars({ '--page-margin': paperSpec(paperOf(paperSize)).cssMargin });
}

type TextItem = { text: string };

// codePicker —— a phantom prop for the Header's access-code picker (a `custom` field, below). It
// never holds real data: the field reads/writes the composer's code selection via context and never
// calls Puck's onChange, so this stays '' and is dropped by fromPuckData (which maps only the named
// identity keys). It exists solely so Puck's typed Config accepts the field on Header.
interface HeaderProps {
  name: string; email: string; phone: string; locationLine: string; site: string; codePicker: string;
}
interface SummaryProps { text: string }
interface ExperienceProps {
  title: string; company: string; location: string; start: string; end: string; bullets: TextItem[];
}
interface EducationProps { school: string; degree: string; start: string; end: string }
interface SkillSetProps { category: string; items: TextItem[] }
interface SocialProps { kind: string; label: string; handle: string }
interface CustomProps { label: string; value: string; kind: string }

// ResumeComponents —— the props shape per fixed section component (keys are the component names).
interface ResumeComponents {
  Header: HeaderProps;
  Summary: SummaryProps;
  Experience: ExperienceProps;
  Education: EducationProps;
  SkillSet: SkillSetProps;
  Social: SocialProps;
  Custom: CustomProps;
}

interface ResumeRootProps { accent: string; fontScale: number; paperSize: PaperSize; coverLetter: string }

// period —— "start – end" / "start – present" for a display line.
function period(start: string, end: string): string {
  return `${start} – ${end === '' ? 'present' : end}`;
}

// filled —— a field has real content once trimmed (empty / whitespace-only = not filled). An entry
// with nothing filled renders NOTHING — no heading, no rule, no separators (owner: "没写东西就整个
// entry 带着那些装饰一起不要渲染"), matching the typst template (an empty section prints no heading).
function filled(s: string | undefined): boolean {
  return (s ?? '').trim() !== '';
}

// contactsOf —— the header's contact fields that actually have content, in order (so an empty field
// never leaves a lone " · " separator).
function contactsOf(...xs: (string | undefined)[]): string[] {
  return xs.map((s) => (s ?? '').trim()).filter((s) => s !== '');
}

// bulletsOf —— experience bullets with real text (drops blank rows so no empty "•" prints).
function bulletsOf(items: TextItem[]): string[] {
  return items.map((i) => (i.text ?? '').trim()).filter((s) => s !== '');
}

// SecHead —— the résumé's section heading, matching the typst `sechead`: accent-red uppercase mono
// label over a thin rule. This IS the "红色 title" — one source of truth for how a heading looks, in
// the renderer the owner sees AND (once Puck drives the PDF) the renderer that prints.
// `lead` marks the heading an entry carries for its section (Experience / Education / Skills): every
// entry renders it and CSS shows it only on the first entry of a run (sm-atoms.css, data-sec-lead),
// so the section is headed once wherever the owner drags its entries.
function SecHead({ title, lead = false }: { title: string; lead?: boolean }): ReactElement {
  return (
    <div className="mt-3 mb-2" data-sec-lead={lead ? '' : undefined}>
      <div data-sec-head className="mono text-[calc(10px*var(--resume-scale))] tracking-[0.14em] uppercase text-(--color-accent)">{title}</div>
      <hr className="mt-1 border-0 border-t border-(--color-rule)" />
    </div>
  );
}

// HeaderCodeField —— the access-code picker shown in the Header component's field panel (the QR is a
// Header element, so its code lives with the Header's fields). Wired to the composer's code selection
// via context; it does NOT use Puck's field value/onChange, so nothing persists into resume_content.
// Empty codes → a placeholder option (SEND still auto-issues a fresh code when none is picked).
function HeaderCodeField(): ReactElement {
  const t = useTranslations('adminShell.composer');
  const tj = useTranslations('adminJobs');
  const { activeCodes, codeId, setCodeId, codeQuery, setCodeQuery, showPicker } = useComposerCodeControl();
  const selectID = useId();
  // P-picker: the group kicker on top is the select's own label; the search row under it has only
  // its short "find" kicker, so two kickers never stack.
  return !showPicker ? <></> : (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectID} className="mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{tj('qr.codeSelectLabel')}</label>
      <CodeSearchField value={codeQuery} onChange={setCodeQuery} testid="composer-code-search" />
      <SelectField id={selectID} testid="composer-code-select" value={codeId} onChange={(e) => setCodeId(e.target.value)} mono>
        {activeCodes.length === 0
          ? <option value="" data-testid="composer-code-empty">{t('codeNone')}</option>
          : activeCodes.map((c) => <option key={c.id} value={c.id}>{c.label} · {c.code}</option>)}
      </SelectField>
    </div>
  );
}

// Label —— a message key (under adminJobs.resumeEditor) → the editor panel's label in the page's
// language. The editor passes t; the print/thumbnail renderers never show field labels, so they pass
// the key itself (resumePuckConfig below).
export type Label = (key: string) => string;
type ResumeConfig = Config<ResumeComponents, ResumeRootProps>;

// resumeConfigFor —— the whole config, its panel labels in the language L speaks. One config shape
// for editor + print; only the labels differ.
export function resumeConfigFor(L: Label): ResumeConfig {
  return {
    root: rootConfig(L),
    components: {
      Header: headerConfig(L), Summary: summaryConfig(L), Experience: experienceConfig(L),
      Education: educationConfig(L), SkillSet: skillSetConfig(L), Social: socialConfig(L),
      Custom: customConfig(L),
    },
  };
}

function rootConfig(L: Label): NonNullable<ResumeConfig['root']> {
  return {
    fields: {
      accent: { type: 'text', label: L('root.accent') },
      fontScale: {
        type: 'select',
        label: L('root.fontScale'),
        options: [
          { label: L('root.compact'), value: 0.9 },
          { label: L('root.normal'), value: 1 },
          { label: L('root.large'), value: 1.1 },
          { label: L('root.xLarge'), value: 1.25 },
        ],
      },
      paperSize: {
        type: 'select',
        label: L('root.paperSize'),
        options: [
          { label: L('root.letter'), value: 'letter' },
          { label: L('root.a4'), value: 'a4' },
        ],
      },
      coverLetter: { type: 'textarea', label: L('root.coverLetter') },
    },
    defaultProps: { accent: '', fontScale: 1, paperSize: 'letter', coverLetter: '' },
    // The canvas is a DOCUMENT preview in the résumé's own fixed paper palette (ink-on-cream, like the
    // PDF) regardless of the editor's day/night — see .sm-resume-paper.
    // Editor: PagedPaper draws one sheet per page in the owner's paper (Letter or A4, aspect-locked so
    // mobile keeps the ratio) and lays the résumé out over them with the PDF's page breaks.
    // Print (metadata.print): the SAME paper scope as a plain flow; print.css picks the named @page for
    // data-paper and pads every page top and bottom with --page-margin, so Chromium's pages are the
    // editor's sheets. One config, both surfaces (the whole point of A3: no second renderer).
    render: ({ children, coverLetter, accent, fontScale, paperSize, puck }) => metaPrint(puck) ? (
      <div
        // data-paper picks the named @page (size) in print.css; gotenberg prints on it (preferCssPageSize)
        data-paper={paperOf(paperSize)}
        className="sm-resume-paper w-full min-h-full px-[7.5%]"
        // eslint-disable-next-line no-restricted-syntax -- accent + font-scale are runtime, props-driven résumé knobs applied as CSS vars
        style={{ ...paperStyle(accent, fontScale), ...pageMarginVar(paperSize) }}
      >
        {children}
        {filled(coverLetter) && (
          <div className="break-before-page pt-8">
            <p className="text-[calc(13px*var(--resume-scale))] leading-[1.6] text-(--color-ink) whitespace-pre-wrap">{coverLetter}</p>
          </div>
        )}
      </div>
    ) : (
      <PagedPaper vars={paperStyle(accent, fontScale)} paper={paperOf(paperSize)}>{children}</PagedPaper>
    ),
  };
}

function headerConfig(L: Label): ComponentConfig<HeaderProps> {
  return {
      label: L('components.header'),
      fields: {
        name: { type: 'text', label: L('header.name') },
        email: { type: 'text', label: L('header.email') },
        phone: { type: 'text', label: L('header.phone') },
        locationLine: { type: 'text', label: L('header.location') },
        site: { type: 'text', label: L('header.site') },
        // The QR's access code — picked here (with the Header's fields), not in a top bar.
        codePicker: { type: 'custom', label: L('header.codePicker'), render: () => <HeaderCodeField /> },
      },
      defaultProps: { name: '', email: '', phone: '', locationLine: '', site: '', codePicker: '' },
      // name (large, lowercase) + contact line on the left; the QR card on the right — the REAL
      // per-application QR when printing (metadata.qrURL), a placeholder frame in the editor. NO job
      // meta (role·company): that's draft context, not résumé content — printing it was the typst
      // divergence the owner hit ("为什么 pdf 有 draft 的 meta"). Nothing filled → render nothing.
      render: ({ name, email, phone, locationLine, site, puck }) => {
        const contacts = contactsOf(email, phone, locationLine, site);
        const qrURL = metaQR(puck);
        // The QR (the access code) belongs on every résumé, so the header shows whenever there's a QR
        // to draw — even before any name/contact is typed. Name + contacts still suppress individually.
        return (filled(name) || contacts.length > 0 || qrURL !== '') ? (
          <div data-sec="header" data-atom>
            <div className="flex items-end justify-between gap-4 pt-1">
              <div className="min-w-0">
                {filled(name) && <div className="font-serif text-[calc(30px*var(--resume-scale))] leading-none text-(--color-ink) lowercase">{name}</div>}
                {contacts.length > 0 && <div className="mono text-[calc(11px*var(--resume-scale))] text-(--color-muted) mt-2">{contacts.join('  ·  ')}</div>}
              </div>
              <div data-sec="qr" className="shrink-0 border border-(--color-accent) rounded-[2px] p-1 leading-none">
                {qrURL !== ''
                  ? <QRCode value={qrURL} size={46} />
                  : <div className="w-[46px] h-[46px] bg-white grid place-items-center mono text-[calc(7px*var(--resume-scale))] text-(--color-faint)">QR</div>}
              </div>
            </div>
            <hr className="mt-2 border-0 border-t-[1.5px] border-(--color-rule)" />
          </div>
        ) : <></>;
      },
  };
}

function summaryConfig(L: Label): ComponentConfig<SummaryProps> {
  return {
      label: L('components.summary'),
      fields: { text: { type: 'textarea', label: L('summary.text') } },
      defaultProps: { text: '' },
      // Empty summary → no heading, no rule, nothing.
      render: ({ text }) => filled(text) ? (
        <div data-sec="summary" data-atom>
          <SecHead title="summary" />
          <p className="text-(--color-ink) text-[calc(13px*var(--resume-scale))] leading-[1.5]">{text}</p>
        </div>
      ) : <></>,
  };
}

function experienceConfig(L: Label): ComponentConfig<ExperienceProps> {
  return {
      label: L('components.experience'),
      fields: {
        title: { type: 'text', label: L('experience.title') },
        company: { type: 'text', label: L('experience.company') },
        location: { type: 'text', label: L('experience.location') },
        start: { type: 'text', label: L('experience.start') },
        end: { type: 'text', label: L('experience.end') },
        bullets: {
          type: 'array', label: L('experience.bullets'),
          arrayFields: { text: { type: 'text', label: L('experience.bullet') } },
        },
      },
      defaultProps: { title: '', company: '', location: '', start: '', end: '', bullets: [] },
      // A blank entry → nothing. Each line only prints when its field has content (no lone " · ", no
      // empty "•", no "– present" for a dateless role).
      render: ({ title, company, location, start, end, bullets }) => {
        const bl = bulletsOf(bullets);
        const dates = filled(start) || filled(end) ? period(start, end) : '';
        const empty = !filled(title) && !filled(company) && !filled(location) && dates === '' && bl.length === 0;
        return empty ? <></> : (
          <div data-sec="experience" className="pt-2">
            {/* the role's heading lines stay together and never end a page (keep-with-next) */}
            <div data-atom data-keep-next>
              <SecHead title="experience" lead />
              <div className="flex items-baseline justify-between gap-3">
                {filled(title) && <div className="font-serif text-[calc(15px*var(--resume-scale))] font-medium text-(--color-ink)">{title}</div>}
                {dates !== '' && <div className="mono text-[calc(9px*var(--resume-scale))] text-(--color-faint) shrink-0">{dates}</div>}
              </div>
              {(filled(company) || filled(location)) && (
                <div className="text-[calc(12px*var(--resume-scale))] mt-1">
                  {filled(company) && <span className="text-(--color-accent)">{company}</span>}
                  {filled(location) && <span className="text-(--color-faint)">{filled(company) ? ` · ${location}` : location}</span>}
                </div>
              )}
            </div>
            {bl.length > 0 && (
              <ul className="mt-1 flex flex-col gap-1">
                {bl.map((b, i) => (
                  <li key={i} data-atom className="flex gap-2 text-[calc(12px*var(--resume-scale))] text-(--color-ink)">
                    <span className="text-(--color-faint)">•</span><span>{b}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      },
  };
}

function educationConfig(L: Label): ComponentConfig<EducationProps> {
  return {
      label: L('components.education'),
      fields: {
        school: { type: 'text', label: L('education.school') },
        degree: { type: 'text', label: L('education.degree') },
        start: { type: 'text', label: L('education.start') },
        end: { type: 'text', label: L('education.end') },
      },
      defaultProps: { school: '', degree: '', start: '', end: '' },
      render: ({ school, degree, start, end }) => {
        const dates = filled(start) || filled(end) ? period(start, end) : '';
        return (!filled(school) && !filled(degree) && dates === '') ? <></> : (
          <div data-sec="education" data-atom className="pt-2">
            <SecHead title="education" lead />
            {filled(school) && <div className="font-serif text-[calc(13px*var(--resume-scale))] font-medium text-(--color-ink)">{school}</div>}
            {filled(degree) && <div className="text-[calc(11px*var(--resume-scale))] text-(--color-muted)">{degree}</div>}
            {dates !== '' && <div className="mono text-[calc(9px*var(--resume-scale))] text-(--color-faint)">{dates}</div>}
          </div>
        );
      },
  };
}

function skillSetConfig(L: Label): ComponentConfig<SkillSetProps> {
  return {
      label: L('components.skillSet'),
      fields: {
        category: { type: 'text', label: L('skillSet.category') },
        items: {
          type: 'array', label: L('skillSet.items'),
          arrayFields: { text: { type: 'text', label: L('skillSet.skill') } },
        },
      },
      defaultProps: { category: '', items: [] },
      // No skills → nothing (a bare category with no items is not shown).
      render: ({ category, items }) => {
        const skills = bulletsOf(items);
        return skills.length === 0 ? <></> : (
          <div data-sec="skillset" data-atom className="pt-1">
            <SecHead title="skills" lead />
            {filled(category) && <div className="mono text-[calc(9px*var(--resume-scale))] uppercase tracking-[0.08em] text-(--color-ink)">{category}</div>}
            <div className="text-[calc(12px*var(--resume-scale))] text-(--color-ink)">{skills.join('  ·  ')}</div>
          </div>
        );
      },
  };
}

function socialConfig(L: Label): ComponentConfig<SocialProps> {
  return {
      label: L('components.social'),
      fields: {
        kind: { type: 'text', label: L('social.kind') },
        label: { type: 'text', label: L('social.label') },
        handle: { type: 'text', label: L('social.handle') },
      },
      defaultProps: { kind: '', label: '', handle: '' },
      render: ({ kind, handle }) => filled(handle) ? (
        <div data-sec="social" data-atom className="mono text-[calc(11px*var(--resume-scale))] text-(--color-ink)">
          {filled(kind) && <span className="text-(--color-muted)">{kind} </span>}{handle}
        </div>
      ) : <></>,
  };
}

function customConfig(L: Label): ComponentConfig<CustomProps> {
  return {
      label: L('components.custom'),
      fields: {
        label: { type: 'text', label: L('custom.label') },
        value: { type: 'textarea', label: L('custom.value') },
        kind: {
          type: 'select', label: L('custom.kind'),
          options: [{ label: L('custom.section'), value: '' }, { label: L('custom.divider'), value: 'divider' }],
        },
      },
      defaultProps: { label: '', value: '', kind: '' },
      // A divider is an intentional decoration (prints the thin rule the typst template draws). A
      // section with no heading AND no body → nothing.
      render: ({ label, value, kind }) => {
        const divider = kind === 'divider';
        return divider
          ? <div data-sec="custom" data-atom className="py-2"><hr className="border-0 border-t border-(--color-rule)" /></div>
          : (!filled(label) && !filled(value)) ? <></> : (
            <div data-sec="custom" data-atom>
              {filled(label) && <SecHead title={label} />}
              {filled(value) && <p className="text-[calc(12px*var(--resume-scale))] text-(--color-ink)">{value}</p>}
            </div>
          );
      },
  };
}

// resumePuckConfig —— the config for <Render> (print, thumbnails): field labels never show there,
// so they stay message keys.
export const resumePuckConfig: ResumeConfig = resumeConfigFor((key) => key);

// useResumeEditorConfig —— the editor's config, labels from adminJobs.resumeEditor. t is stable per
// locale, so Puck keeps one config object across renders.
export function useResumeEditorConfig(): ResumeConfig {
  const t = useTranslations('adminJobs.resumeEditor');
  return useMemo(() => resumeConfigFor((key) => t(key)), [t]);
}
