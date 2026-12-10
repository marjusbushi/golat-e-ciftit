# Golat e çiftit

Aplikacion web (PWA) për golat, buxhetin dhe zakonet e një çifti. Çdo e ardhur ndahet vetë: së pari shpenzimet fikse sipas të ardhurave reale të muajit, pastaj buxhetet me përqindje. Llogaritë ushqejnë golat financiarë, ndërsa zakonet shënohen çdo ditë.

Nuk ka hap ndërtimi. Dosja `public/` është i gjithë aplikacioni.

## Struktura

- `public/index.html`: ndërfaqja dhe llogaritjet.
- `public/backend.js`: hyrja me email, familja dhe sinkronizimi me Supabase.
- `public/config.js`: adresa dhe çelësi publik i Supabase. **Duhet plotësuar.**
- `public/sw.js`, `public/manifest.webmanifest`: instalimi në telefon.
- `supabase/schema.sql`: tabelat, rregullat e aksesit dhe funksionet.

## Vendosja në punë

### 1. Baza e të dhënave (Supabase)

Projekti `golat-e-ciftit` ekziston te Supabase (rajoni Europe), skema është ekzekutuar dhe `public/config.js` është plotësuar.

Mbetet një hap: te **Authentication > Emails > Magic Link**, shto `{{ .Token }}` në tekst, që emaili të ketë edhe kodin 6-shifror. Pa këtë punon vetëm lidhja, dhe ajo hapet në shfletues e jo te aplikacioni i instaluar.

### 2. Hostimi

Çdo shërbim për faqe statike mjafton (Cloudflare Pages, Netlify, Vercel). Lidhe me këtë repository, pa komandë ndërtimi, me dosje daljeje `public`.

Pastaj te Supabase, **Authentication > URL Configuration**, vendos adresën e aplikacionit si `Site URL`.

### 3. Përdorimi

1. I pari hyn me email, zgjedh "Krijo familjen" dhe shkruan dy emrat.
2. Te **Rregullat** gjen kodin e ftesës dhe ia jep partnerit.
3. Partneri hyn me emailin e vet, zgjedh "Bashkohu me kod" dhe pastaj tregon kush është.
4. Në telefon: menyja e shfletuesit, "Add to Home Screen".

## Siguria

Çelësi `anon` është publik me qëllim. Të dhënat mbrohen nga rregullat në `schema.sql`: çdo përdorues sheh dhe ndryshon vetëm rreshtat e familjes së vet, dhe një familje ka më së shumti dy anëtarë.

## Çfarë nuk është bërë ende

- **Njoftimet në telefon.** Kërkojnë një funksion në server me orar. Shtohen pasi projekti i Supabase të ekzistojë.
- **Puna pa internet.** Aplikacioni hapet, por të dhënat lexohen dhe ruhen vetëm me lidhje.
- **Kalimi i të dhënave** nga faqja e mëparshme. Nis bosh.

## Testimi

- `supabase/schema.sql` është ekzekutuar në Postgres 16 me rregullat e aksesit të provuara për tre përdorues.
- Ekranet janë parë në gjerësi 390 px me të dhëna prove.
- Te projekti i vërtetë: skema u ekzekutua me sukses dhe një kërkesë pa hyrje refuzohet te të tre tabelat dhe te funksionet.
- Hyrja me email dhe sinkronizimi mes dy pajisjeve **nuk janë provuar ende**, sepse aplikacioni nuk ka adresë.
