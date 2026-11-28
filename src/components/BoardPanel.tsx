import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { format } from "date-fns";
import { CheckCircle2, Megaphone, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SystemSelect } from "@/components/ui/system-select";
import { SystemDate } from "@/components/ui/system-date";
import { PageHeader } from "@/components/PageHeader";
import {
  AUDIENCE_LABEL,
  closePost,
  markRead,
  postState,
  postStats,
  publishPost,
  updatePost,
  type BoardAudience,
  type BoardInput,
  type BoardPost,
  type useBoard,
} from "@/lib/board";

type Board = ReturnType<typeof useBoard>;
type Company = { id: string; name: string };
const when = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm");
const STATE_LABEL = { no_ar: "No ar", encerrado: "Encerrado", vencido: "Vencido" } as const;

/** Mural: recados da nutricionista para a carteira e do Master para clientes e nutricionistas. */
export function BoardPanel({
  board,
  role,
  userId,
  companies,
  focusCompany,
}: {
  board: Board;
  role: string;
  userId: string | null;
  /** Empresas que quem escreve pode escolher: a carteira da nutricionista ou todas, para o Master. */
  companies: Company[];
  focusCompany: string;
}) {
  const master = role === "admin_master";
  const author = master || role === "nutricionista";
  const [view, setView] = useState<"recebidos" | "enviados">(master ? "enviados" : "recebidos");
  const [editing, setEditing] = useState<BoardPost | null | undefined>(undefined);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stats, setStats] = useState(new Map<string, { recipients: number; reads: number }>());
  const [confirmDelete, setConfirmDelete] = useState("");
  const names = useMemo(() => new Map(companies.map((c) => [c.id, c.name])), [companies]);

  const sent = useMemo(
    () =>
      board.posts.filter((post) => {
        if (!master && post.author_id !== userId) return false;
        // Empresa em foco no topo: só o que chega a ela.
        if (!focusCompany) return true;
        return (
          post.audience === "todos_clientes" ||
          post.audience === "todos" ||
          post.board_post_clients.some((c) => c.client_id === focusCompany)
        );
      }),
    [board.posts, master, userId, focusCompany],
  );
  const sentKey = sent.map((post) => post.id).join(",");
  useEffect(() => {
    if (!author || !sentKey) return;
    let alive = true;
    void postStats(sentKey.split(","))
      .then((map) => alive && setStats(map))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [author, sentKey, board.posts]);

  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy("");
    }
  };

  const audienceText = (post: BoardPost) => {
    if (post.audience !== "clientes") return AUDIENCE_LABEL[post.audience];
    const list = post.board_post_clients.map((c) => names.get(c.client_id) ?? "Empresa");
    return list.length > 3
      ? `${list.slice(0, 3).join(", ")} e mais ${list.length - 3}`
      : list.join(", ");
  };

  return (
    <section className="board-page space-y-6">
      <PageHeader
        title="Mural"
        description={
          master
            ? "Recados para empresas, para todos os clientes ou para as nutricionistas."
            : role === "nutricionista"
              ? "Recados para as empresas da sua carteira e avisos da TiNutri."
              : "Recados da sua nutricionista e da TiNutri. Confirme a leitura de cada um."
        }
        action={
          author && !board.notInstalled ? (
            <Button className="dashboard-primary h-11" onClick={() => setEditing(null)}>
              <Plus />
              Novo recado
            </Button>
          ) : undefined
        }
      />

      {board.notInstalled ? (
        <p role="status" className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
          {author
            ? "O mural ainda não foi instalado no banco. Aplique o SQL 37 (docs/sql/37-mural.sql)."
            : "O mural ainda não está disponível."}
        </p>
      ) : (
        <>
          {author && !master && (
            <div role="tablist" aria-label="Recados" className="flex gap-2 border-b pb-3">
              {(
                [
                  [
                    "recebidos",
                    `Recebidos${board.unread.length ? ` (${board.unread.length})` : ""}`,
                  ],
                  ["enviados", "Enviados"],
                ] as const
              ).map(([id, label]) => (
                <Button
                  key={id}
                  role="tab"
                  aria-selected={view === id}
                  variant={view === id ? "default" : "ghost"}
                  onClick={() => setView(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
          {error && (
            <p role="alert" className="clients-error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="clients-notice flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              {notice}
            </p>
          )}
          {board.error && !board.notInstalled && (
            <p role="alert" className="clients-error">
              {board.error}
            </p>
          )}

          {view === "recebidos" && !master ? (
            board.received.length === 0 ? (
              <Empty text="Nenhum recado no momento." />
            ) : (
              <div className="space-y-3">
                {board.received.map((post) => {
                  const unread = !board.read.has(post.id);
                  return (
                    <article
                      key={post.id}
                      className={`board-post rounded-2xl border bg-card p-5 ${post.important ? "is-important" : ""}`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {post.important && (
                          <span className="board-chip is-important">Importante</span>
                        )}
                        {unread && <span className="board-chip">Novo</span>}
                      </div>
                      <h2 className="card-title mt-2 break-words">{post.title}</h2>
                      <p className="mt-2 whitespace-pre-line break-words text-sm">{post.body}</p>
                      <p className="mt-3 text-xs text-muted-foreground">
                        {post.author_name || "TiNutri"} ·{" "}
                        {post.author_role === "master" ? "TiNutri" : "Nutricionista"} ·{" "}
                        <time dateTime={post.created_at}>{when(post.created_at)}</time>
                      </p>
                      <div className="mt-4">
                        {unread ? (
                          <Button
                            variant="outline"
                            disabled={busy === post.id}
                            onClick={() =>
                              void run(post.id, async () => {
                                await markRead(post.id);
                                board.setRead((prev) => new Set(prev).add(post.id));
                              })
                            }
                          >
                            <CheckCircle2 />
                            {busy === post.id ? "Registrando…" : "Li o recado"}
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                            <CheckCircle2 className="size-4 text-primary" />
                            Leitura confirmada
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : sent.length === 0 ? (
            <Empty
              text={
                focusCompany
                  ? "Nenhum recado para a empresa escolhida no topo."
                  : "Nenhum recado publicado ainda."
              }
            />
          ) : (
            <div className="space-y-3">
              {sent.map((post) => {
                const state = postState(post);
                const stat = stats.get(post.id);
                return (
                  <article key={post.id} className="board-post rounded-2xl border bg-card p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`board-chip ${state === "no_ar" ? "is-live" : ""}`}>
                        {STATE_LABEL[state]}
                      </span>
                      {post.important && (
                        <span className="board-chip is-important">Importante</span>
                      )}
                    </div>
                    <h2 className="card-title mt-2 break-words">{post.title}</h2>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line break-words text-sm text-muted-foreground">
                      {post.body}
                    </p>
                    <dl className="board-meta mt-3 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="inline text-muted-foreground">Para: </dt>
                        <dd className="inline">
                          {audienceText(post)}
                          {post.audience !== "nutricionistas" && post.client_roles === "gestores"
                            ? " · só admin e gerente"
                            : ""}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline text-muted-foreground">Leitura: </dt>
                        <dd className="inline tabular-nums">
                          {stat ? `${stat.reads} de ${stat.recipients} pessoas` : "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline text-muted-foreground">Publicado: </dt>
                        <dd className="inline">
                          {when(post.created_at)}
                          {master && post.author_id !== userId ? ` por ${post.author_name}` : ""}
                        </dd>
                      </div>
                      {post.expires_at && (
                        <div>
                          <dt className="inline text-muted-foreground">Validade: </dt>
                          <dd className="inline">{when(post.expires_at)}</dd>
                        </div>
                      )}
                    </dl>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button variant="outline" onClick={() => setEditing(post)}>
                        <Pencil />
                        Editar
                      </Button>
                      {state === "no_ar" && (
                        <Button
                          variant="outline"
                          disabled={busy === post.id}
                          onClick={() =>
                            void run(post.id, async () => {
                              await closePost(post.id);
                              await board.reload();
                              setNotice("Recado encerrado. Ele saiu do mural de quem recebeu.");
                            })
                          }
                        >
                          <X />
                          Encerrar
                        </Button>
                      )}
                      {confirmDelete === post.id ? (
                        <span className="flex flex-wrap items-center gap-2 text-sm">
                          Apagar de vez, com as leituras?
                          <Button
                            variant="destructive"
                            disabled={busy === post.id}
                            onClick={() =>
                              void run(post.id, async () => {
                                await closePost(post.id, true);
                                setConfirmDelete("");
                                await board.reload();
                                setNotice("Recado apagado.");
                              })
                            }
                          >
                            Apagar
                          </Button>
                          <Button variant="ghost" onClick={() => setConfirmDelete("")}>
                            Voltar
                          </Button>
                        </span>
                      ) : (
                        <Button variant="ghost" onClick={() => setConfirmDelete(post.id)}>
                          <Trash2 />
                          Apagar
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {editing !== undefined && (
        <Composer
          post={editing}
          master={master}
          companies={companies}
          focusCompany={focusCompany}
          onClose={() => setEditing(undefined)}
          onSaved={async (message) => {
            setEditing(undefined);
            setView("enviados");
            await board.reload();
            setNotice(message);
          }}
        />
      )}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border bg-card px-5 py-10 text-center">
      <Megaphone className="mx-auto size-8 text-muted-foreground" />
      <p className="mt-3 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Composer({
  post,
  master,
  companies,
  focusCompany,
  onClose,
  onSaved,
}: {
  post: BoardPost | null;
  master: boolean;
  companies: Company[];
  focusCompany: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const ids = { title: useId(), body: useId(), audience: useId(), roles: useId(), date: useId() };
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [important, setImportant] = useState(post?.important ?? false);
  const [audience, setAudience] = useState<BoardAudience>(post?.audience ?? "clientes");
  const [roles, setRoles] = useState<"todos" | "gestores">(post?.client_roles ?? "todos");
  const [chosen, setChosen] = useState<string[]>(
    post
      ? post.board_post_clients.map((c) => c.client_id)
      : focusCompany && companies.some((c) => c.id === focusCompany)
        ? [focusCompany]
        : companies.length === 1
          ? [companies[0].id]
          : [],
  );
  const [expires, setExpires] = useState(post?.expires_at ? post.expires_at.slice(0, 10) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editing = Boolean(post);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!editing && audience === "clientes" && chosen.length === 0) {
      setError("Escolha ao menos uma empresa.");
      return;
    }
    const input: BoardInput = {
      title: title.trim(),
      body: body.trim(),
      important,
      audience,
      clientRoles: roles,
      clients: chosen,
      // A validade vale até o fim do dia escolhido, no horário local.
      expiresAt: expires ? new Date(`${expires}T23:59:59`).toISOString() : null,
    };
    setSaving(true);
    setError("");
    try {
      if (post) await updatePost(post.id, input);
      else await publishPost(input);
      await onSaved(editing ? "Recado atualizado." : "Recado publicado.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar o recado.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        className="client-dialog flex max-h-[90svh] w-[calc(100%_-_2rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-2xl bg-card p-0"
        overlayClassName="bg-black/35"
      >
        <DialogHeader className="shrink-0 border-b px-5 py-5 pr-12 text-left sm:px-6">
          <DialogTitle className="text-xl">{editing ? "Editar recado" : "Novo recado"}</DialogTitle>
          <DialogDescription className="mt-2 text-xs leading-relaxed">
            {editing
              ? "O destino não muda. Para outro público, publique outro recado."
              : "Quem recebe vê o recado no mural e confirma a leitura."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} aria-busy={saving} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 thin-scroll overflow-y-auto">
            <fieldset disabled={saving} className="min-w-0 space-y-4 px-5 py-5 sm:px-6">
              <div>
                <label htmlFor={ids.title} className="mb-2 block text-xs font-medium">
                  Título *
                </label>
                <input
                  id={ids.title}
                  required
                  minLength={2}
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Carne moída aberta vale 24 horas"
                />
              </div>
              <div>
                <label htmlFor={ids.body} className="mb-2 block text-xs font-medium">
                  Recado *
                </label>
                <textarea
                  id={ids.body}
                  required
                  maxLength={4000}
                  rows={6}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={important}
                  onChange={(e) => setImportant(e.target.checked)}
                />
                Importante: fica no topo e aparece no Início de quem recebe
              </label>

              {master && (
                <div>
                  <label htmlFor={ids.audience} className="mb-2 block text-xs font-medium">
                    Para quem
                  </label>
                  <SystemSelect
                    id={ids.audience}
                    value={audience}
                    disabled={editing}
                    onChange={(e) => setAudience(e.target.value as BoardAudience)}
                  >
                    {(Object.keys(AUDIENCE_LABEL) as BoardAudience[]).map((key) => (
                      <option key={key} value={key}>
                        {AUDIENCE_LABEL[key]}
                      </option>
                    ))}
                  </SystemSelect>
                </div>
              )}

              {audience === "clientes" && (
                <fieldset className="rounded-xl border p-3" disabled={editing}>
                  <legend className="px-1 text-sm font-semibold">
                    {master ? "Empresas" : "Empresas da sua carteira"}
                  </legend>
                  {companies.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {master ? "Nenhuma empresa ativa." : "Sua carteira ainda não tem empresas."}
                    </p>
                  ) : (
                    <>
                      {companies.length > 1 && !editing && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setChosen(
                              chosen.length === companies.length ? [] : companies.map((c) => c.id),
                            )
                          }
                        >
                          {chosen.length === companies.length
                            ? "Limpar seleção"
                            : "Selecionar todas"}
                        </Button>
                      )}
                      <div className="grid gap-x-4 sm:grid-cols-2">
                        {companies.map((company) => (
                          <label
                            key={company.id}
                            className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={chosen.includes(company.id)}
                              onChange={(e) =>
                                setChosen((prev) =>
                                  e.target.checked
                                    ? [...prev, company.id]
                                    : prev.filter((id) => id !== company.id),
                                )
                              }
                            />
                            <span className="min-w-0 break-words">{company.name}</span>
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </fieldset>
              )}

              {audience !== "nutricionistas" && (
                <div>
                  <label htmlFor={ids.roles} className="mb-2 block text-xs font-medium">
                    Quem da empresa vê
                  </label>
                  <SystemSelect
                    id={ids.roles}
                    value={roles}
                    disabled={editing}
                    onChange={(e) => setRoles(e.target.value as "todos" | "gestores")}
                  >
                    <option value="todos">Toda a equipe</option>
                    <option value="gestores">Só admin e gerente</option>
                  </SystemSelect>
                </div>
              )}

              <div>
                <label htmlFor={ids.date} className="mb-2 block text-xs font-medium">
                  Mostrar até (opcional)
                </label>
                <SystemDate
                  id={ids.date}
                  value={expires}
                  min={format(new Date(), "yyyy-MM-dd")}
                  onChange={(e) => setExpires(e.target.value)}
                />
              </div>
            </fieldset>
          </div>
          <div className="client-dialog-footer shrink-0 border-t px-5 py-4 sm:px-6">
            {error && (
              <p role="alert" className="clients-error mb-3">
                {error}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
                <X />
                Cancelar
              </Button>
              <Button type="submit" disabled={saving} className="dashboard-primary">
                <Megaphone />
                {saving ? "Salvando…" : editing ? "Salvar recado" : "Publicar recado"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
