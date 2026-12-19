// Two real connections provision the same new user at once. Needs the local
// Supabase stack (`supabase start`); it talks only to that Docker container.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { psql } from "./psql.mjs";

const authId = randomUUID();
const login = (holdSeconds) => psql(`
begin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"${authId}","role":"authenticated"}', true) \\gset
select public.ensure_personal_space();
select pg_sleep(${holdSeconds}) \\gset
commit;
`);

const counts = () => psql(`
select count(distinct u.id), count(distinct s.id), count(m.*)
from public.users u
left join public.spaces s on s.owner_user_id = u.id
left join public.space_members m on m.user_id = u.id
where u.auth_user_id = '${authId}';
`);

await psql(`insert into auth.users (id, email, email_confirmed_at)
values ('${authId}', '${authId}@example.test', now());`);

try {
  const first = login(2);
  const second = new Promise((resolve) => setTimeout(resolve, 500)).then(() => login(0));
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a, b, "both logins must return the same space");
  assert.equal(await counts(), "1|1|1");
  console.log("concurrent first login: ok");
} finally {
  await psql(`
delete from public.space_members m using public.users u where m.user_id = u.id and u.auth_user_id = '${authId}';
delete from public.spaces s using public.users u where s.owner_user_id = u.id and u.auth_user_id = '${authId}';
delete from public.users where auth_user_id = '${authId}';
delete from auth.users where id = '${authId}';`);
}
