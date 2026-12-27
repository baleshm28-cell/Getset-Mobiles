import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  createAdminFaq,
  deleteAdminFaq,
  deleteFaqFromFirestore,
  fetchApprovedFaqs,
  hydrateServerFaqsFromSnapshot,
  loadFaqsFromFirestore,
  saveFaqToFirestore,
  syncAllAdminFaqsToPinecone,
  updateAdminFaq,
  type ApprovedFaqPayload,
} from '../lib/faqsApi';

const DEFAULT_CATEGORIES = [
  'General',
  'Buying',
  'Reservations',
  'Orders & Delivery',
  'Returns',
  'Selling',
  'Support',
];

export function AdminFaqsView() {
  const [faqs, setFaqs] = useState<ApprovedFaqPayload[]>([]);
  const [notDecidedTopics, setNotDecidedTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [category, setCategory] = useState('General');
  const [saving, setSaving] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadFaqs = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const serverData = await fetchApprovedFaqs();
      setFaqs(serverData.faqs);
      setNotDecidedTopics(serverData.notDecidedTopics);

      // Hydrate from Firestore if saved documents exist; otherwise seed Firestore once on admin view
      if (auth.currentUser) {
        try {
          const fsRows = await loadFaqsFromFirestore();
          if (fsRows && fsRows.length > 0) {
            const hydrated = await hydrateServerFaqsFromSnapshot(fsRows);
            setFaqs(hydrated.faqs);
            setNotDecidedTopics(hydrated.notDecidedTopics);
          } else if (fsRows && fsRows.length === 0 && serverData.faqs.length > 0) {
            const actor = auth.currentUser.email || 'admin';
            for (const faq of serverData.faqs) {
              await saveFaqToFirestore(faq, actor);
            }
          }
        } catch {
          // Non-fatal: continue with server approved FAQ store
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load approved FAQs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFaqs();
  }, [loadFaqs]);

  const resetForm = () => {
    setEditingId(null);
    setQuestion('');
    setAnswer('');
    setCategory('General');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');

    const q = question.trim();
    const a = answer.trim();
    const c = category.trim() || 'General';
    if (q.length < 5) {
      setErrorMsg('Question must be at least 5 characters.');
      return;
    }
    if (a.length < 5) {
      setErrorMsg('Answer must be at least 5 characters.');
      return;
    }

    setSaving(true);
    try {
      const actor = auth.currentUser?.email || 'admin';
      if (editingId) {
        const res = await updateAdminFaq(editingId, { question: q, answer: a, category: c });
        setFaqs((prev) => prev.map((item) => (item.id === editingId ? res.faq : item)));
        try {
          await saveFaqToFirestore(res.faq, actor);
        } catch {
          // Server already updated; surface non-blocking notice below
        }
        setStatusMsg(
          res.pineconeSynced
            ? 'FAQ updated and re-indexed in Pinecone.'
            : `FAQ updated, but Pinecone sync failed: ${res.pineconeError || 'Check server secrets.'}`,
        );
      } else {
        const res = await createAdminFaq({ question: q, answer: a, category: c });
        setFaqs((prev) => [...prev, res.faq]);
        try {
          await saveFaqToFirestore(res.faq, actor);
        } catch {
          // Server already updated
        }
        setStatusMsg(
          res.pineconeSynced
            ? 'FAQ added, embedded with Gemini, and stored in Pinecone.'
            : `FAQ added, but Pinecone sync failed: ${res.pineconeError || 'Check server secrets.'}`,
        );
      }
      resetForm();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save FAQ.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (faq: ApprovedFaqPayload) => {
    setErrorMsg('');
    setStatusMsg('');
    setDeletingId(faq.id);
    try {
      const res = await deleteAdminFaq(faq.id);
      setFaqs((prev) => prev.filter((item) => item.id !== faq.id));
      if (editingId === faq.id) resetForm();
      try {
        await deleteFaqFromFirestore(faq.id);
      } catch {
        // Non-blocking if offline
      }
      setStatusMsg(
        res.pineconeDeleted
          ? 'FAQ deleted and removed from Pinecone.'
          : `FAQ deleted locally, but Pinecone vector removal failed: ${res.pineconeError || 'Check server secrets.'}`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete FAQ.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSyncAll = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setSyncingAll(true);
    try {
      const res = await syncAllAdminFaqsToPinecone();
      const refreshed = await fetchApprovedFaqs();
      setFaqs(refreshed.faqs);
      setStatusMsg(
        `Embedded and synced ${res.count} approved FAQ(s) to Pinecone index "${res.indexName}" (namespace: ${res.namespace})${res.created ? ' — index created' : ''}.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to sync FAQs to Pinecone.');
    } finally {
      setSyncingAll(false);
    }
  };

  const syncedCount = faqs.filter((f) => f.pineconeSynced).length;

  return (
    <div className="space-y-6">
      {/* Header summary & sync action */}
      <section className="gsm-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent)]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                Approved Mobii Help FAQs
              </h2>
              <p className="text-xs text-[var(--gsm-ink-muted)]">
                Embedded with Gemini (<span className="font-mono">gemini-embedding-2</span>, 768 dims) and stored in the dedicated Gemini Pinecone index namespace{' '}
                <span className="font-mono">faqs</span>. Customer data and internal documents are blocked from indexing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadFaqs()}
              className="gsm-btn gsm-btn-outline min-h-[38px] px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              disabled={syncingAll || faqs.length === 0}
              onClick={() => void handleSyncAll()}
              className="gsm-btn gsm-btn-primary min-h-[38px] px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} aria-hidden="true" />
              {syncingAll ? 'Syncing to Pinecone...' : 'Sync all FAQs to Pinecone'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--gsm-ink-muted)]">
          <span>
            Approved FAQs: <strong className="text-[var(--gsm-ink)]">{faqs.length}</strong>
          </span>
          <span>
            Synced in Pinecone: <strong className="text-emerald-700 dark:text-emerald-300">{syncedCount}/{faqs.length}</strong>
          </span>
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-800 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </p>
        )}
        {statusMsg && (
          <p
            role="status"
            className="flex items-start gap-2 rounded-xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-3 py-2 text-xs font-medium text-[var(--gsm-ink)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{statusMsg}</span>
          </p>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[0.95fr_1.35fr] lg:items-start">
        {/* Add / Edit FAQ form */}
        <form onSubmit={handleSubmit} className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[var(--gsm-ink)]">
              {editingId ? 'Edit approved FAQ' : 'Add approved FAQ'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[var(--gsm-accent)] underline"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="faq-category" className="block text-xs font-semibold text-[var(--gsm-ink)]">
              Category
            </label>
            <select
              id="faq-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="gsm-input w-full text-sm"
            >
              {DEFAULT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="faq-question" className="block text-xs font-semibold text-[var(--gsm-ink)]">
              Question
            </label>
            <input
              id="faq-question"
              type="text"
              maxLength={240}
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. How long does delivery take?"
              className="gsm-input w-full text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="faq-answer" className="block text-xs font-semibold text-[var(--gsm-ink)]">
              Approved answer
            </label>
            <textarea
              id="faq-answer"
              rows={4}
              maxLength={1200}
              required
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Write only approved public help details. Do not include customer data or internal notes."
              className="gsm-input w-full resize-y text-sm"
            />
            <p className="text-[11px] text-[var(--gsm-ink-muted)]">
              {answer.length}/1200 chars · Emails, mobile numbers, IMEIs, Aadhaar/PAN, OTPs, and internal-only text are automatically rejected.
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="gsm-btn gsm-btn-primary w-full justify-center"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {saving
              ? editingId
                ? 'Updating & re-indexing...'
                : 'Saving & indexing...'
              : editingId
                ? 'Save changes & update Pinecone'
                : 'Add FAQ & index in Pinecone'}
          </button>

          {/* Explicitly excluded undecided policy topics */}
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[var(--gsm-ink)]">
              <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-300" aria-hidden="true" />
              Not Decided (excluded from indexing)
            </div>
            <p className="mt-1 text-[11px] text-[var(--gsm-ink-muted)]">
              Mobii will not guess these topics and will offer 24x7 Support instead until approved:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-[var(--gsm-ink)]">
              {notDecidedTopics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
          </div>
        </form>

        {/* FAQ list */}
        <section className="space-y-3">
          {loading ? (
            <div className="gsm-card p-6 text-sm text-[var(--gsm-ink-muted)]">
              Loading approved FAQs...
            </div>
          ) : faqs.length === 0 ? (
            <div className="gsm-card p-6 text-sm text-[var(--gsm-ink-muted)]">
              No approved FAQs added yet. Use the form to add one and index it in Pinecone.
            </div>
          ) : (
            faqs.map((faq) => (
              <article key={faq.id} className="gsm-card space-y-2.5 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--gsm-ink-muted)]">
                        {faq.category}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          faq.pineconeSynced
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {faq.pineconeSynced ? 'Indexed in Pinecone' : 'Pending Pinecone sync'}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--gsm-ink)] sm:text-base">
                      {faq.question}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(faq.id);
                        setQuestion(faq.question);
                        setAnswer(faq.answer);
                        setCategory(faq.category || 'General');
                        setErrorMsg('');
                        setStatusMsg('');
                      }}
                      className="gsm-btn gsm-btn-outline min-h-[34px] px-2.5 text-xs"
                      aria-label={`Edit FAQ: ${faq.question}`}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === faq.id}
                      onClick={() => void handleDelete(faq)}
                      className="gsm-btn gsm-btn-outline min-h-[34px] px-2.5 text-xs text-rose-700 hover:border-rose-500 dark:text-rose-300"
                      aria-label={`Delete FAQ: ${faq.question}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {deletingId === faq.id ? 'Removing...' : 'Delete'}
                    </button>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[var(--gsm-ink-muted)]">
                  {faq.answer}
                </p>

                {faq.lastSyncError && (
                  <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                    Sync issue: {faq.lastSyncError}
                  </p>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
