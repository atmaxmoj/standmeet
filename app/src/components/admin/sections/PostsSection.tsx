// PostsSection —— /admin/posts (动态): the owner's timeline. A composer card on top (text, a pool
// image, who may see it, post), then the timeline with its own toolbar (show which audience, search),
// one ruled row per post with its audience and, on hover, the other audiences and delete.
// Visibility is the post's own (posts.md): private = the owner only, public = everyone,
// roles = visitors whose code carries one of the listed roles.

'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { ChatMarkdown } from '@standmeet/sdk';

import { Chip } from '@/components/admin/atoms/Chip';
import { ListPane } from '@/components/admin/ListPane';
import { LoadMore } from '@/components/admin/LoadMore';
import { PickerSearchField } from '@/components/admin/PickerSearchField';
import { SectionHeader } from '@/components/admin/SectionHeader';
import { PoolList } from '@/components/admin/sections/corpus/CorpusAssetsPanel';
import { EmptyReason, useEmptyCheck } from '@/components/admin/sections/corpus/EmptyCheck';
import styles from '@/components/admin/sections/PostsSection.module.css';
import {
  usePosts, VISIBILITIES, type PostsHook, type PostView, type Visibility,
} from '@/lib/admin/use-posts';
import { usePostComposer } from '@/lib/admin/use-post-composer';
import { isPublicRole, useRoles } from '@/lib/admin/use-roles';
import { resolveBtnClass } from '@/lib/admin/btn-styles';
import { usePending } from '@/lib/ui/use-pending';
import { totalLabel } from '@/lib/state/create-paged-store';
import { DANGER_ACTION_CLASS, usePendingRun, useTrashUndo } from '@/lib/ui/danger-action';
import { useFocusAfterRemove } from '@/lib/ui/focus-after-remove';
import { useRefocusOnChange } from '@/lib/ui/refocus-on-change';
import { useStamp } from '@/lib/ui/use-stamp';
import { useToast } from '@/lib/ui/toast';
import { useReportError } from '@/lib/ui/use-report-error';
import { expandURIsForReader } from '@/lib/writings/asset-transforms';

export function PostsSection() {
  const t = useTranslations('adminCorpus.posts');
  const hook = usePosts();
  return (
    <>
      <SectionHeader
        kicker={t('kicker')} slug="posts"
        count={totalLabel(hook.page.total, (n) => t('count', { n }))}
      />
      <Composer hook={hook} />
      <Toolbar hook={hook} />
      <ListPane
        status={hook.page.status} count={hook.page.items.length}
        empty={<p className="mt-6 font-serif text-body text-(--color-muted)" data-testid="posts-empty">{t('empty')}</p>}
      >
        <div className={styles.list} data-testid="posts-list">
          {hook.page.items.map((p) => <PostRow key={p.id} post={p} hook={hook} />)}
        </div>
        <LoadMore page={hook.page} testid="posts-load-more" />
      </ListPane>
    </>
  );
}

function Composer({ hook }: { hook: PostsHook }) {
  const t = useTranslations('adminCorpus.posts');
  const toast = useToast();
  const report = useReportError();
  const c = usePostComposer(hook, () => toast.success(t('posted')), report);
  const [pool, setPool] = useState(false);
  const empty = useEmptyCheck(c.body);
  const bodyId = useId();
  // Pending, not disabled: aria-busy + sm-pending while a post is in flight; a repeat press is ignored.
  const pending = usePending(c.busy);
  return (
    <div className={styles.composer}>
      {/* A visible label names the box; a placeholder would go on the first keystroke. */}
      <label htmlFor={bodyId} className="block mb-2 mono text-meta tracking-[0.14em] uppercase text-(--color-muted)">{t('placeholder')}</label>
      <textarea
        id={bodyId} ref={empty.ref} className={styles.body} value={c.body} rows={3}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        aria-invalid={empty.show} aria-describedby={empty.describedBy}
        onChange={(e) => c.setBody(() => e.target.value)} onKeyDown={c.onKey} data-testid="posts-composer-body"
      />
      <div className={styles.bar}>
        <Audience value={c.vis} onChange={c.setVis} roleIDs={c.roleIDs} onRoles={c.setRoleIDs} />
        {/* Its own reserved line at the top of the bar: it never wraps into the row or moves POST. */}
        <EmptyReason id={empty.id} show={empty.show} className="block sm-status-line basis-full order-first" />
        <div className={styles.actions}>
          {/* The pool chip keeps one name and discloses the files: aria-expanded carries open/closed,
              and sm-g-more draws ▸ / ▾ from it. */}
          <Chip onClick={() => setPool((v) => !v)} active={pool} expanded={pool} testid="posts-composer-pool-toggle">
            <span className="sm-g-more">{t('poolLabel')}</span>
          </Chip>
          {/* Stays enabled (MWG forms): an empty post says why and puts the cursor in the text;
              a roles post with no code chosen keeps its reason beside the picker. */}
          <button
            type="button" {...pending.props(empty.guard(c.submit))} data-testid="posts-composer-submit"
            className={`sm-hit sm-pending ${resolveBtnClass('solid')}`}
          >
            {t('submit')}
          </button>
        </div>
      </div>
      {/* After the bar, not inside the audience line: a status line there pushed the bar out of line. */}
      <PickCodesStatus show={c.vis === 'roles' && c.roleIDs.length === 0} />
      {pool && (
        <div className={styles.pool}>
          <PoolList onThisEntry={[]} insertIntoBody={(md) => c.setBody((b) => `${b}${md}\n`)} testid="posts-composer" />
        </div>
      )}
    </div>
  );
}

// Audience —— who will see the post being written: three chips, and the roles when "roles".
function Audience({ value, onChange, roleIDs, onRoles }: {
  value: Visibility; onChange: (v: Visibility) => void;
  roleIDs: readonly string[]; onRoles: (ids: string[]) => void;
}) {
  const t = useTranslations('adminCorpus.posts');
  return (
    <div className={styles.audience}>
      <span className={styles.label}>{t('audience')}</span>
      {TIER_ORDER.map((v) => (
        <Chip key={v} active={value === v} onClick={() => onChange(v)} testid={`posts-composer-vis-${v}`}>
          {t(`vis.${v}`)}
        </Chip>
      ))}
      {value === 'roles' && <RolePicker chosen={roleIDs} onChange={onRoles} />}
    </div>
  );
}

// PickCodesStatus —— why "post" stays off while no code is picked. Always mounted (role="status") with
// one line reserved, so the reason is announced when it appears and nothing below it moves.
function PickCodesStatus({ show }: { show: boolean }) {
  const t = useTranslations('adminCorpus.posts');
  return (
    <p role="status" className="sm-status-line m-0 font-serif text-small text-(--color-muted)">
      {show ? t('pickCodes') : null}
    </p>
  );
}

// TIER_ORDER —— the three tiers from narrowest to widest, the order every reach control uses
// (only me · people with a code · everyone), whatever order the product lists them in.
const TIER_RANK: Record<string, number> = { private: 0, roles: 1, public: 2 };
const TIER_ORDER: readonly Visibility[] = [...VISIBILITIES].sort(
  (a, b) => (TIER_RANK[a] ?? 9) - (TIER_RANK[b] ?? 9),
);

function RolePicker({ chosen, onChange }: { chosen: readonly string[]; onChange: (ids: string[]) => void }) {
  const t = useTranslations('adminCorpus.posts');
  // Not the builtin public role: "every visitor without a code" is the public audience already.
  const roles = useRoles().roles.filter((r) => !isPublicRole(r));
  const toggle = (id: string) =>
    onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <span className={styles.roles} role="group" aria-label={t('rolesLabel')} data-testid="posts-composer-roles">
      {roles.map((r) => (
        <Chip key={r.id} active={chosen.includes(r.id)} onClick={() => toggle(r.id)} testid={`posts-composer-role-${r.id}`}>
          {r.name}
        </Chip>
      ))}
    </span>
  );
}

// Toolbar —— the timeline's own controls: which audience to show, and a search.
function Toolbar({ hook }: { hook: PostsHook }) {
  const t = useTranslations('adminCorpus.posts');
  const { params, setParams } = hook.page;
  const shown = params.visibility ?? '';
  return (
    <div className={styles.toolbar}>
      <div className={styles.audience}>
        <span className={styles.label}>{t('show')}</span>
        <Chip active={shown === ''} onClick={() => setParams({ visibility: '' })} testid="posts-filter-all">
          {t('filterAll')}
        </Chip>
        {TIER_ORDER.map((v) => (
          <Chip key={v} active={shown === v} onClick={() => setParams({ visibility: v })} testid={`posts-filter-${v}`}>
            {t(`vis.${v}`)}
          </Chip>
        ))}
      </div>
      <div className={styles.search}>
        <PickerSearchField
          value={params.q ?? ''} onChange={(q) => setParams({ q })}
          placeholder={t('search')} testid="posts-search"
        />
      </div>
    </div>
  );
}

function PostRow({ post, hook }: { post: PostView; hook: PostsHook }) {
  const t = useTranslations('adminCorpus.posts');
  const stamp = useStamp();
  return (
    <article className={styles.row} data-row="post" data-testid={`post-row-${post.id}`}>
      <div className={styles.meta}>
        <time dateTime={post.created_at}>{stamp.minute(post.created_at)}</time>
        {post.updated_at !== post.created_at && <span>{t('edited')}</span>}
        <span className={styles.badge} data-testid={`post-visibility-${post.id}`}>{t(`vis.${post.visibility}`)}</span>
        <RowActions post={post} hook={hook} />
      </div>
      <div className={styles.text}>
        <ChatMarkdown source={expandURIsForReader(post.body, post.asset_urls)} />
      </div>
    </article>
  );
}

// RowActions —— change the audience to another one, or delete. "roles" is offered only to a post
// that already names roles (a role list is chosen in the composer, not guessed here).
function RowActions({ post, hook }: { post: PostView; hook: PostsHook }) {
  const t = useTranslations('adminCorpus.posts');
  const report = useReportError();
  const others = VISIBILITIES.filter((v) => v !== post.visibility
    && (v !== 'roles' || post.visible_role_ids.length > 0));
  // The pressed chip leaves (it becomes the badge), and under an audience filter the whole row may
  // leave: focus goes to this row's delete, or to the next row's, never <body>.
  const away = useFocusAfterRemove<HTMLSpanElement>();
  const stamp = useStamp();
  useRefocusOnChange(post.visibility, () => away.ref.current?.querySelector<HTMLElement>('[data-remove]'));
  return (
    <span className={styles.rowActions} ref={away.ref}>
      <span className={styles.label}>{t('changeTo')}</span>
      {others.map((v) => (
        <Chip key={v} onClick={() => { away.arm(); hook.setVisibility(post, v).catch(report); }} testid={`post-visibility-set-${post.id}-${v}`}>
          {t(`vis.${v}`)}
        </Chip>
      ))}
      <DeleteBtn id={post.id} hook={hook} name={stamp.minute(post.created_at)} />
    </span>
  );
}

// `name` is the post's time, its only title: "delete: 2026-11-20 09:14" for a screen reader.
function DeleteBtn({ id, hook, name }: { id: string; hook: PostsHook; name: string }) {
  const t = useTranslations('adminCorpus.posts');
  const undo = useTrashUndo();
  const report = useReportError();
  // A delete moves the post to the trash, so it does not ask first: the toast offers the restore.
  // A second press while it runs is ignored; aria-busy + sm-pending show it is running.
  const pending = usePendingRun();
  // The row leaves on success: focus goes to the next post's delete, never <body>.
  const away = useFocusAfterRemove();
  const onClick = () => pending.run(() => { away.arm(); return hook.remove(id).then(() => undo(t('deleted'), id), report); });
  return (
    <button
      type="button" ref={away.ref} data-remove="" onClick={onClick} data-testid={`post-delete-${id}`} aria-label={`${t('delete')}: ${name}`}
      aria-busy={pending.busy} className={`sm-hit sm-pending ${DANGER_ACTION_CLASS}`}
    >
      {t('delete')}
    </button>
  );
}
