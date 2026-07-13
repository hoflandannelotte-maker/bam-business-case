# Business Case voor AI - BAM Wood Concepts

Interactief winstmodel: wat is er nodig om van 140 naar 1.400 projecten per jaar te groeien, met een realistische workforce en een positief resultaat?

## Lokaal draaien

```bash
npm install
npm run dev
```

Open http://localhost:3000

## Live zetten via GitHub + Vercel

1. Maak een repository aan op github.com (New repository, bijv. `bam-business-case`, private is prima)
2. In de terminal, vanuit deze map:

```bash
git init
git add .
git commit -m "Business case model BAM Wood Concepts"
git branch -M main
git remote add origin https://github.com/JOUW-USERNAME/bam-business-case.git
git push -u origin main
```

3. Ga naar vercel.com/new, kies "Import Git Repository", selecteer de repo en klik Deploy
4. Elke volgende `git push` deployt automatisch een nieuwe versie

## Het model

- Omzet per project: EUR 214.286 (alleen voor geleverde projecten, binnen capaciteit)
- Kostenbasis vandaag: EUR 35,0 mln (140 projecten, 110 FTE, 0,78 FTE per project)
- Kosten = vaste kosten (aandeel instelbaar) + workforce x kosten per FTE
- Capaciteit = workforce / FTE per project; vraag boven capaciteit levert geen omzet
