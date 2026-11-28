import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const MASTER = "00000000-0000-4000-8000-000000000001";
const NUTRI = "00000000-0000-4000-8000-000000000002";
const NUTRI2 = "00000000-0000-4000-8000-000000000003";
const ADMIN_A = "00000000-0000-4000-8000-000000000004";
const OP_A = "00000000-0000-4000-8000-000000000005";
const ADMIN_B = "00000000-0000-4000-8000-000000000006";
const OUTSIDER = "00000000-0000-4000-8000-000000000007";
const A = "10000000-0000-4000-8000-000000000001";
const B = "10000000-0000-4000-8000-000000000002";

async function database() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema private;
    create table auth.users(id uuid primary key, email text unique);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function private.tinutri_master(u uuid) returns boolean language sql stable as $$select coalesce(u='${MASTER}'::uuid,false)$$;
    grant usage on schema public, auth, private to authenticated, service_role;
    grant execute on function auth.uid(), private.tinutri_master(uuid) to authenticated, service_role;
    create type public.app_role as enum('admin','admin_master','admin_cliente','gerente','nutricionista','operator');
    create table public.clients(id uuid primary key, name text);
    create table public.profiles(user_id uuid primary key references auth.users(id), client_id uuid references public.clients(id), name text, active boolean not null default true);
    create table public.user_roles(user_id uuid references auth.users(id), role public.app_role, unique(user_id, role));
    create table public.nutritionist_clients(nutritionist_user_id uuid references auth.users(id), client_id uuid references public.clients(id));
    insert into public.clients values ('${A}','Empresa A'), ('${B}','Empresa B');
    insert into auth.users values ('${MASTER}','m@x.com'),('${NUTRI}','n@x.com'),('${NUTRI2}','n2@x.com'),
      ('${ADMIN_A}','aa@x.com'),('${OP_A}','oa@x.com'),('${ADMIN_B}','ab@x.com'),('${OUTSIDER}','o@x.com');
    insert into public.profiles values ('${MASTER}',null,'Master',true),('${NUTRI}',null,'Nutri Ana',true),('${NUTRI2}',null,'Nutri Bia',true),
      ('${ADMIN_A}','${A}','Admin A',true),('${OP_A}','${A}','Operador A',true),('${ADMIN_B}','${B}','Admin B',true);
    insert into public.user_roles values ('${MASTER}','admin_master'),('${NUTRI}','nutricionista'),('${NUTRI2}','nutricionista'),
      ('${ADMIN_A}','admin_cliente'),('${OP_A}','operator'),('${ADMIN_B}','admin_cliente');
    insert into public.nutritionist_clients values ('${NUTRI}','${A}');`);
  const sql = await readFile(new URL("../docs/sql/37-mural.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);
  return db;
}
const as = (db, user) =>
  db.exec(`reset role; set request.jwt.claim.sub='${user}'; set role authenticated;`);
const publish = async (
  db,
  user,
  { audience = "clientes", roles = "todos", clients = [], title = "Aviso", expires = null } = {},
) => {
  await as(db, user);
  const { rows } = await db.query(
    "select public.board_publish($1,'Texto do recado',false,$2,$3,$4::uuid[],$5) as id",
    [title, audience, roles, `{${clients.join(",")}}`, expires],
  );
  return rows[0].id;
};
const visible = async (db, user) => {
  await as(db, user);
  const { rows } = await db.query(
    "select title from public.board_posts order by created_at, title",
  );
  return rows.map((r) => r.title);
};

test("nutricionista publica para empresa da carteira e só ela recebe", async () => {
  const db = await database();
  await publish(db, NUTRI, { clients: [A], title: "Carne moída 24 h" });
  assert.deepEqual(await visible(db, ADMIN_A), ["Carne moída 24 h"]);
  assert.deepEqual(await visible(db, OP_A), ["Carne moída 24 h"]);
  assert.deepEqual(await visible(db, ADMIN_B), []);
  assert.deepEqual(await visible(db, NUTRI2), []);
  assert.deepEqual(await visible(db, OUTSIDER), []);
  assert.deepEqual(await visible(db, NUTRI), ["Carne moída 24 h"]);
  assert.deepEqual(await visible(db, MASTER), ["Carne moída 24 h"]);
});

test("nutricionista não publica fora da carteira nem para públicos do Master", async () => {
  const db = await database();
  await assert.rejects(publish(db, NUTRI, { clients: [B] }), /carteira/);
  await assert.rejects(publish(db, NUTRI, { clients: [A, B] }), /carteira/);
  for (const audience of ["todos_clientes", "nutricionistas", "todos"])
    await assert.rejects(publish(db, NUTRI, { audience }), /carteira/);
  await assert.rejects(publish(db, NUTRI, { clients: [] }), /ao menos uma empresa/);
});

test("quem não é Master nem nutricionista não publica nem grava direto nas tabelas", async () => {
  const db = await database();
  await assert.rejects(publish(db, ADMIN_A, { clients: [A] }), /Master e as nutricionistas/);
  await as(db, NUTRI);
  await assert.rejects(
    db.exec(
      `insert into public.board_posts(author_role,title,body,audience) values('nutricionista','x y','z','todos')`,
    ),
  );
  await assert.rejects(
    db.exec(`insert into public.board_reads(post_id,user_id) values(gen_random_uuid(),'${NUTRI}')`),
  );
});

test("recado só para gestores não chega ao operador", async () => {
  const db = await database();
  await publish(db, NUTRI, { clients: [A], roles: "gestores", title: "Só gestores" });
  assert.deepEqual(await visible(db, ADMIN_A), ["Só gestores"]);
  assert.deepEqual(await visible(db, OP_A), []);
});

test("Master alcança nutricionistas, todos os clientes ou todo mundo", async () => {
  const db = await database();
  await publish(db, MASTER, { audience: "nutricionistas", title: "1 Nutris" });
  await publish(db, MASTER, { audience: "todos_clientes", title: "2 Clientes" });
  await publish(db, MASTER, { audience: "todos", title: "3 Todos" });
  await publish(db, MASTER, { clients: [B], title: "4 Só B" });
  assert.deepEqual(await visible(db, NUTRI), ["1 Nutris", "3 Todos"]);
  assert.deepEqual(await visible(db, NUTRI2), ["1 Nutris", "3 Todos"]);
  assert.deepEqual(await visible(db, ADMIN_A), ["2 Clientes", "3 Todos"]);
  assert.deepEqual(await visible(db, ADMIN_B), ["2 Clientes", "3 Todos", "4 Só B"]);
  assert.deepEqual(await visible(db, OUTSIDER), []);
  await assert.rejects(
    publish(db, MASTER, { audience: "todos", clients: [A] }),
    /empresas escolhidas/,
  );
});

test("leitura é registrada só por destinatário e o resumo é só de quem escreveu", async () => {
  const db = await database();
  const id = await publish(db, NUTRI, { clients: [A] });
  await as(db, ADMIN_A);
  await db.query("select public.board_mark_read($1)", [id]);
  await db.query("select public.board_mark_read($1)", [id]);
  await as(db, ADMIN_B);
  await db.query("select public.board_mark_read($1)", [id]);
  await as(db, NUTRI);
  const stats = (await db.query("select * from public.board_stats(array[$1]::uuid[])", [id]))
    .rows[0];
  assert.deepEqual([stats.recipients, stats.reads], [2, 1]);
  await as(db, NUTRI2);
  assert.equal(
    (await db.query("select * from public.board_stats(array[$1]::uuid[])", [id])).rows.length,
    0,
  );
  await as(db, ADMIN_A);
  assert.equal((await db.query("select count(*)::int as n from public.board_reads")).rows[0].n, 1);
  await as(db, OP_A);
  assert.equal((await db.query("select count(*)::int as n from public.board_reads")).rows[0].n, 0);
});

test("encerrado ou vencido sai do ar para quem recebe e fica no histórico de quem escreveu", async () => {
  const db = await database();
  const closed = await publish(db, NUTRI, { clients: [A], title: "Encerrado" });
  await publish(db, NUTRI, { clients: [A], title: "No ar" });
  await as(db, NUTRI);
  await db.query("select public.board_close($1)", [closed]);
  await db.exec(
    "reset role; update public.board_posts set expires_at = now() - interval '1 minute' where title = 'No ar'",
  );
  assert.deepEqual(await visible(db, ADMIN_A), []);
  assert.deepEqual(await visible(db, NUTRI), ["Encerrado", "No ar"]);
  await assert.rejects(
    publish(db, NUTRI, { clients: [A], expires: "2000-01-01T00:00:00Z" }),
    /futura/,
  );
});

test("só o autor ou o Master editam, encerram e apagam", async () => {
  const db = await database();
  const id = await publish(db, NUTRI, { clients: [A] });
  await as(db, NUTRI2);
  await assert.rejects(
    db.query("select public.board_update($1,'Outro','Texto',true,null)", [id]),
    /não encontrado/,
  );
  await assert.rejects(db.query("select public.board_close($1, true)", [id]), /não encontrado/);
  await as(db, NUTRI);
  await db.query("select public.board_update($1,'Título novo','Texto novo',true,null)", [id]);
  assert.deepEqual(await visible(db, ADMIN_A), ["Título novo"]);
  await as(db, MASTER);
  await db.query("select public.board_close($1, true)", [id]);
  assert.deepEqual(await visible(db, NUTRI), []);
});

test("aviso no celular sai uma vez, com os destinatários", async () => {
  const db = await database();
  await publish(db, NUTRI, { clients: [A], title: "Aviso novo" });
  await db.exec("reset role; set role service_role");
  const first = (await db.query("select * from public.claim_board_pushes()")).rows;
  assert.equal(first.length, 1);
  assert.deepEqual([...first[0].recipients].sort(), [ADMIN_A, OP_A].sort());
  assert.equal((await db.query("select * from public.claim_board_pushes()")).rows.length, 0);
  await as(db, NUTRI);
  await assert.rejects(db.query("select * from public.claim_board_pushes()"));
});
