/** Reads everything public on Neesh into search documents. Only text that a logged-out visitor can already open. */
import { supabase } from '../../config/supabase';
import { SPARK_FEED_STATES } from '../../constants/sparkStates';
import { sanitizeRichTextInput } from '../../utils/htmlSanitizer';
import { Doc, Passage } from './engine';
import { cleanText } from './text';

const PAGE = 1000, GROUP = 100;
const PROJECT = 'id, owner_id, title, slug, one_line_summary, introduction, description, industry, status, deleted, created_at, kb_searchable_in_search';
const SPARK = 'id, founder_id, startup_name, one_sentence_pitch, problem_solving, current_traction, biggest_unknown, state, created_at, domains(name, slug)';

const text = (raw: unknown, max = 6000) => cleanText(sanitizeRichTextInput(raw)).slice(0, max);

async function all(query: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if ((data || []).length < PAGE) return rows;
  }
}

/** Rows that belong to these ids, grouped by id. */
async function related(table: string, columns: string, by: string, ids: string[], narrow: (q: any) => any = (q) => q): Promise<Map<string, any[]>> {
  const out = new Map<string, any[]>();
  for (let i = 0; i < ids.length; i += GROUP) {
    const rows = await all((a, b) => narrow(supabase.from(table).select(columns).in(by, ids.slice(i, i + GROUP))).order('id').range(a, b));
    for (const r of rows) out.set(String(r[by]), [...(out.get(String(r[by])) || []), r]);
  }
  return out;
}

function sections(raw: unknown, skip: (s: string) => boolean): Passage[] {
  let fields: any = raw;
  // The page editor sometimes saves this list as text inside text.
  for (let i = 0; i < 2 && typeof fields === 'string'; i++) { try { fields = JSON.parse(fields); } catch { return []; } }
  if (!Array.isArray(fields)) return [];
  return fields
    .filter((f) => f && typeof f === 'object' && !/^(image|video|form|button|link|embed|gallery|divider)/i.test(String(f.type || '')))
    .map((f) => ({ label: text(f.sectionTitle || f.title || 'The page', 80), text: text(f.value || f.content), weight: 0.85 }))
    .filter((p) => p.text && !skip(p.label) && !skip(p.text));
}

async function spotlightDocs(projects: any[]): Promise<Doc[]> {
  const live = projects.filter((p) => !p.deleted && String(p.status || '').toLowerCase() === 'published');
  if (!live.length) return [];
  const { isExcludedDataSection } = await import('../../controllers/BlogController');
  const ids = live.map((p) => String(p.id)), open = live.filter((p) => p.kb_searchable_in_search).map((p) => String(p.id));
  const [blogs, asked, links, documents] = await Promise.all([
    related('blogs', 'id, project_id, heading, introduction, content, custom_fields', 'project_id', ids),
    related('spotlight_visitor_questions', 'id, project_id, question, answer', 'project_id', ids, (q) => q.eq('status', 'ANSWERED').not('answer', 'is', null)),
    related('spotlights', 'id, project_id, spark_id', 'project_id', ids),
    related('documents', 'id, project_id, content', 'project_id', open, (q) => q.eq('is_active', true).not('content', 'is', null)),
  ]);
  return live.map((p) => {
    const id = String(p.id), blog = blogs.get(id)?.[0];
    return {
      key: `SPOTLIGHT:${id}`, id, type: 'SPOTLIGHT', title: text(p.title, 160) || 'Startup', ownerId: String(p.owner_id || ''), domain: p.industry || 'Startup',
      url: p.slug ? `/p/${p.slug}-${id}` : `/p/${id}`, createdAt: p.created_at, linkedSparkId: links.get(id)?.find((l) => l.spark_id)?.spark_id || null,
      passages: [
        { label: 'Summary', text: text(p.one_line_summary), weight: 1 },
        { label: 'Introduction', text: text(blog?.introduction || p.introduction), weight: 0.95 },
        { label: 'About', text: text(p.description), weight: 0.9 },
        { label: 'The page', text: text(blog?.content, 12000), weight: 0.85 },
        ...sections(blog?.custom_fields, isExcludedDataSection),
        ...(asked.get(id) || []).slice(0, 30).map((q) => ({ label: 'A visitor question', text: text(`${q.question}\n${q.answer}`, 1500), weight: 0.75 })),
        ...(documents.get(id) || []).slice(0, 10).map((d) => ({ label: "The founder's documents", text: text(d.content, 20000), weight: 0.75, document: true })),
      ].filter((x) => x.text),
    } as Doc;
  });
}

async function sparkDocs(sparks: any[]): Promise<Doc[]> {
  const live = sparks.filter((s) => SPARK_FEED_STATES.includes(String(s.state || '') as any));
  if (!live.length) return [];
  const ids = live.map((s) => String(s.id));
  const [answers, comments] = await Promise.all([
    related('interactions', 'id, spark_id, content, founder_response, created_at, explorer_profiles(user_id)', 'spark_id', ids, (q) => q.not('content', 'is', null)),
    related('spark_comments', 'id, spark_id, author_id, body', 'spark_id', ids, (q) => q.is('deleted_at', null)),
  ]);
  return live.map((s) => {
    const id = String(s.id), said = (answers.get(id) || []).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return {
      key: `SPARK:${id}`, id, type: 'SPARK', title: text(s.startup_name, 160) || 'Startup idea', ownerId: String(s.founder_id || ''),
      domain: s.domains?.name || 'Startup', domainSlug: s.domains?.slug || '', url: `/spark/${id}`, createdAt: s.created_at, answers: said.length,
      passages: [
        { label: 'The idea', text: text(s.one_sentence_pitch), weight: 1 },
        { label: 'The problem', text: text(s.problem_solving), weight: 0.95 },
        { label: 'Progress so far', text: text(s.current_traction), weight: 0.6 },
        { label: 'What the founder wants to know', text: text(s.biggest_unknown), weight: 0.6 },
        // The Spark page shows the ten newest answers.
        ...said.slice(0, 10).flatMap((a) => [
          { label: 'An Explorer', text: text(a.content, 1500), weight: 0.45, by: 'explorer' as const, authorId: String(a.explorer_profiles?.user_id || '') },
          { label: "The founder's reply", text: text(a.founder_response, 1500), weight: 0.6 },
        ]),
        ...(comments.get(id) || []).slice(-40).map((c) => ({ label: 'A comment', text: text(c.body, 1500), weight: 0.35, by: 'comment' as const, authorId: String(c.author_id || ''), id: String(c.id) })),
      ].filter((x) => x.text),
    } as Doc;
  });
}

export async function loadEverything(): Promise<Doc[]> {
  const [projects, sparks] = await Promise.all([
    all((a, b) => supabase.from('projects').select(PROJECT).eq('deleted', false).ilike('status', 'published').order('id').range(a, b)),
    all((a, b) => supabase.from('sparks').select(SPARK).in('state', [...SPARK_FEED_STATES]).order('id').range(a, b)),
  ]);
  return (await Promise.all([spotlightDocs(projects), sparkDocs(sparks)])).flat();
}

/** Pages where anything changed since then, read again in full. */
export async function loadChanges(since: string): Promise<{ removed: string[]; docs: Doc[] }> {
  const changed = async (table: string, id: string, ...times: string[]) =>
    (await all((a, b) => supabase.from(table).select(id).or(times.map((t) => `${t}.gte.${since}`).join(',')).order(id).range(a, b))).map((r) => String(r[id] || ''));
  const [p1, p2, p3, p4, p5, s1, s2, s3] = await Promise.all([
    changed('projects', 'id', 'updated_at', 'created_at'),
    changed('blogs', 'project_id', 'updated_at', 'created_at'),
    changed('documents', 'project_id', 'updated_at', 'created_at'),
    changed('spotlight_visitor_questions', 'project_id', 'answered_at'),
    changed('spotlights', 'project_id', 'updated_at', 'created_at'),
    changed('sparks', 'id', 'updated_at', 'created_at', 'last_activity_at'),
    changed('interactions', 'spark_id', 'created_at', 'completed_at'),
    changed('spark_comments', 'spark_id', 'created_at', 'edited_at', 'deleted_at'),
  ]);
  const unique = (...lists: string[][]) => [...new Set(lists.flat())].filter(Boolean);
  const projectIds = unique(p1, p2, p3, p4, p5), sparkIds = unique(s1, s2, s3);
  const rows = async (table: string, columns: string, ids: string[]) => [...(await related(table, columns, 'id', ids)).values()].flat();
  const [projects, sparks] = await Promise.all([rows('projects', PROJECT, projectIds), rows('sparks', SPARK, sparkIds)]);
  const docs = (await Promise.all([spotlightDocs(projects), sparkDocs(sparks)])).flat();
  return { removed: [...projectIds.map((i) => `SPOTLIGHT:${i}`), ...sparkIds.map((i) => `SPARK:${i}`)], docs };
}
