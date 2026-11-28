import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/** Mural (SQL 37): tabelas ainda fora dos tipos gerados do Supabase. */
const db = supabase as unknown as SupabaseClient;

export type BoardAudience = "clientes" | "todos_clientes" | "nutricionistas" | "todos";
export type BoardPost = {
  id: string;
  author_id: string | null;
  author_name: string;
  author_role: "master" | "nutricionista";
  title: string;
  body: string;
  important: boolean;
  audience: BoardAudience;
  client_roles: "todos" | "gestores";
  expires_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  board_post_clients: { client_id: string }[];
};
export type BoardInput = {
  title: string;
  body: string;
  important: boolean;
  audience: BoardAudience;
  clientRoles: "todos" | "gestores";
  clients: string[];
  expiresAt: string | null;
};

export const AUDIENCE_LABEL: Record<BoardAudience, string> = {
  clientes: "Empresas escolhidas",
  todos_clientes: "Todos os clientes",
  nutricionistas: "Nutricionistas",
  todos: "Todos (clientes e nutricionistas)",
};

export function postState(post: BoardPost, now = new Date()) {
  if (post.closed_at) return "encerrado" as const;
  if (post.expires_at && new Date(post.expires_at) <= now) return "vencido" as const;
  return "no_ar" as const;
}

/** Recebido: alguém escreveu para esta pessoa. O Master vê tudo pela regra de linha, mas não é destinatário. */
export function receivedPosts(posts: BoardPost[], userId: string | null, master: boolean) {
  if (master) return [];
  return posts.filter((post) => post.author_id !== userId && postState(post) === "no_ar");
}

const missing = (error: { code?: string; message?: string } | null) =>
  Boolean(
    error &&
    (error.code === "PGRST205" || error.code === "42P01" || /board_/.test(error.message ?? "")),
  );

/** Recados visíveis e leituras da pessoa; atualiza a cada dois minutos para o selo do menu. */
export function useBoard(enabled: boolean, userId: string | null, master: boolean) {
  const [posts, setPosts] = useState<BoardPost[]>([]);
  const [read, setRead] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [notInstalled, setNotInstalled] = useState(false);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!enabled || !userId) return;
    setLoading(true);
    const [list, reads] = await Promise.all([
      db
        .from("board_posts")
        .select("*, board_post_clients(client_id)")
        .order("created_at", { ascending: false })
        .limit(200),
      db.from("board_reads").select("post_id").eq("user_id", userId),
    ]);
    setLoading(false);
    if (list.error || reads.error) {
      setNotInstalled(missing(list.error ?? reads.error));
      setError("Não foi possível carregar o mural.");
      return;
    }
    setError("");
    setNotInstalled(false);
    setPosts((list.data ?? []) as BoardPost[]);
    setRead(new Set(((reads.data ?? []) as { post_id: string }[]).map((row) => row.post_id)));
  }, [enabled, userId]);
  useEffect(() => {
    void reload();
    if (!enabled) return;
    const timer = window.setInterval(() => void reload(), 120_000);
    return () => window.clearInterval(timer);
  }, [enabled, reload]);
  const received = receivedPosts(posts, userId, master);
  const unread = received.filter((post) => !read.has(post.id));
  return { posts, read, received, unread, error, notInstalled, loading, reload, setRead };
}

const rpc = async (name: string, args: Record<string, unknown>) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message || "Não foi possível concluir.");
  return data as unknown;
};

export const publishPost = (input: BoardInput) =>
  rpc("board_publish", {
    p_title: input.title,
    p_body: input.body,
    p_important: input.important,
    p_audience: input.audience,
    p_client_roles: input.clientRoles,
    p_clients: input.audience === "clientes" ? input.clients : [],
    p_expires_at: input.expiresAt,
  });
export const updatePost = (id: string, input: BoardInput) =>
  rpc("board_update", {
    p_id: id,
    p_title: input.title,
    p_body: input.body,
    p_important: input.important,
    p_expires_at: input.expiresAt,
  });
export const closePost = (id: string, remove = false) =>
  rpc("board_close", { p_id: id, p_delete: remove });
export const markRead = (id: string) => rpc("board_mark_read", { p_id: id });
export async function postStats(ids: string[]) {
  if (!ids.length) return new Map<string, { recipients: number; reads: number }>();
  const rows = (await rpc("board_stats", { p_ids: ids })) as {
    post_id: string;
    recipients: number;
    reads: number;
  }[];
  return new Map(rows.map((row) => [row.post_id, row]));
}
