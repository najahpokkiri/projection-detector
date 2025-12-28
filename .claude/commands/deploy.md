---
description: Deploy to Vercel via GitHub (validate, commit, push)
allowed-tools: Bash(npm run *), Bash(git *)
---

# Deploy to Production

Deploys the app to Vercel via GitHub auto-deploy.

## Workflow

1. **Run validation** to ensure code is ready:
```bash
npm run validate
```

2. **Check git status** for changes:
```bash
git status
```

3. **Stage and commit** changes (if validation passes):
```bash
git add -A
git commit -m "your commit message"
```

4. **Push to GitHub** (triggers Vercel auto-deploy):
```bash
git push origin main
```

5. **Verify deployment** at: https://projection-detector.vercel.app

## Quick Deploy (all steps)

For a quick deploy after changes:
```bash
npm run validate && git add -A && git commit -m "deploy: description" && git push origin main
```

## Notes

- Vercel auto-deploys on every push to `main`
- Build takes ~30-60 seconds
- Preview deployments created for PRs
