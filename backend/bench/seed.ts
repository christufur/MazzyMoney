// Fills the bench database with a repeatable household. Refuses any database not named *_bench_test.
import { SQL } from 'bun';

const url = process.env.DATABASE_URL ?? '';
if (!/\/mazzy_bench_test(\?|$)/.test(url)) throw new Error('Refusing to seed: not mazzy_bench_test');
const sql = new SQL(url.replace(/\?.*$/, ''), { max: 1 });
const rows = Number(process.env.BENCH_ROWS ?? 20000); // per user
const years = Number(process.env.BENCH_YEARS ?? 5);

await sql.unsafe(`
TRUNCATE users CASCADE;
SELECT setseed(0.42);
INSERT INTO users (id,email,"fullName","passwordHash","updatedAt")
  SELECT 'u'||n, 'bench'||n||'@example.test', 'Bench '||n, 'x', now() FROM generate_series(1,2) n;
INSERT INTO accounts (id,"userId",name,type,subtype,"currentBalance","isManual","isLiability","lastUpdatedAt","createdAt")
  SELECT 'u'||u||'-a'||a, 'u'||u, 'Account '||a, CASE WHEN a>5 THEN 'credit' ELSE 'depository' END, 'checking',
    1000*a+0.37, false, a>5, date_trunc('day',now()), date_trunc('day',now())-interval '1 day'*(100-a) FROM generate_series(1,2) u, generate_series(1,8) a;
INSERT INTO balance_snapshots (id,"accountId",date,balance)
  SELECT a.id||'-'||d, a.id, (now()-interval '1 day'*d)::date, round((a."currentBalance"+random()*500)::numeric,2)
  FROM accounts a, generate_series(0,729) d;
INSERT INTO transactions (id,"plaidTransactionId","userId","accountId",name,"merchantName",amount,date,"primaryCategory","pfcPrimary",categories,notes,"isTransfer",hidden,reviewed,"createdAt","updatedAt")
  SELECT 'u'||u||'-t'||n, 'u'||u||'-p'||n, 'u'||u, 'u'||u||'-a'||(1+n%8), 'POS PURCHASE STORE '||m, CASE WHEN n%7=0 THEN NULL ELSE 'Store '||m END,
    CASE WHEN n%20=0 THEN -round((r*3000+1)::numeric,2) ELSE round((r*150+1)::numeric,2) END,
    date_trunc('day',now())-interval '1 day'*(n%(365*${years})),
    (ARRAY['Groceries','Dining','Shopping','Transportation','Entertainment','Bills & Utilities','Healthcare','Travel','Income','Other','Snacks','Personal Care'])[1+m%12],
    'GENERAL_MERCHANDISE', '{}', CASE WHEN n%50=0 THEN 'note '||n END, n%15=0, n%100=0, n%365*${years}>14, now(), now()
  FROM generate_series(1,2) u, (SELECT n, random() r, (random()*400)::int m FROM generate_series(1,${rows}) n) g;
INSERT INTO budgets (id,"userId",name,category,amount,"startDate","isActive",rollover,"createdAt","updatedAt")
  SELECT 'u'||u||'-b'||i, 'u'||u, c, c, 400+i*10, date_trunc('month',now())-interval '30 months', true, i%2=0, now()-interval '1 hour'*i, now()
  FROM generate_series(1,2) u, unnest(ARRAY['Groceries','Dining','Shopping','Transportation','Entertainment','Bills & Utilities','Healthcare','Travel','Snacks','Personal Care']) WITH ORDINALITY x(c,i);
INSERT INTO rules (id,"userId",priority,"matchMerchant","setCategory","updatedAt")
  SELECT 'u'||u||'-r'||i, 'u'||u, i, 'rule merchant '||i, 'Shopping', now() FROM generate_series(1,2) u, generate_series(1,30) i;
INSERT INTO recurring_series (id,"userId","merchantKey","displayName","averageAmount","intervalDays","lastDate","nextDate","updatedAt")
  SELECT 'u'||u||'-s'||i,'u'||u,'k'||i,'Sub '||i,10+i,30,(now()-interval '5 days')::date,(now()+interval '1 day'*i)::date,now() FROM generate_series(1,2) u, generate_series(1,25) i;
`);
await sql.unsafe('VACUUM ANALYZE');
console.log(`seeded ${rows} transactions per user over ${years} years`);
await sql.end();
