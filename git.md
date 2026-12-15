# Git rules for three people, one hour

Goal: never block each other, never lose work, never fight merge conflicts at 21:55.

## Branches

| Branch | Owner | Folder |
|---|---|---|
| `data` | Emre | `seed/` |
| `backend` | Soner | `server/` |
| `frontend` | Zafer | `public/` |
| `main` | Soner merges at the end, after the test | - |

Nobody commits to `main` directly. Each person works only on their own branch and only in their own folder.
Because the folders never overlap, merging the three branches together is conflict-free.

## Start

```
git clone https://github.com/s10ege/mongodb-hackathon.git
cd mongodb-hackathon
git switch <your-branch>          # data, backend or frontend (already exist on GitHub)
npm install
cp .env.example .env               # paste the shared Atlas URI
```

## While working

1. Stage only your own folder: `git add seed/` (Emre), `git add server/` (Soner), `git add public/` (Zafer). Never `git add .` or `git add -A`.
2. Commit small working steps every 5-10 minutes, message prefix = your area: `seed: ...`, `server: ...`, `public: ...`.
3. Push to your own branch: `git push origin <your-branch>`. Never `--force`, never push to someone else's branch.
4. Shared files (`package.json`, `init.md`, `git.md`, `.env.example`, `.gitignore`, `README.md`) change only after a word in the group, and only Soner changes them.
5. Never put `.env`, `node_modules/` or the Atlas password in git. The repo is PUBLIC. If a secret slips in, say so immediately: rotate the Atlas password (rewriting history is not enough).

## Trying the others' work on your laptop

Any time, merge the others' latest pushes into your branch so `npm start` runs the whole app:

```
git fetch origin
git merge origin/data origin/backend origin/frontend
```

This cannot conflict while everyone stays in their own folder. If it does conflict, someone touched another person's folder: `git merge --abort` and sort it out together.

## Final merge to main (Soner, at freeze time)

```
git switch main
git pull
git merge origin/data
git merge origin/backend
git merge origin/frontend
npm install && npm run seed && npm start      # run the demo script from init.md end to end
git push origin main
```

After that, only demo fixes, committed by Soner on `main`.

## Telling your coding agent

"Follow git.md. I am <name>, my branch is <branch>, I only edit and stage files under <folder>. Commit and push small working steps to my branch."
