# Git Commit Message Conventions

A standardized guide for writing clear, consistent, and meaningful commit messages in this project.

**Project Type:** Django Ninja API
**Version Control:** Git
**Based on:** Conventional Commits + Angular Style Guide

---

## Table of Contents

1. [Commit Message Format](#commit-message-format)
2. [Commit Types](#commit-types)
3. [Writing Guidelines](#writing-guidelines)
4. [Examples](#examples)

---

## Commit Message Format

```
<emoji> <type>(<scope>): <subject>

<body>

<footer>
```

### Structure Breakdown

| Part | Description | Required | Max Length |
|------|-------------|----------|-----------|
| **emoji** | Icon matching the type | ✅ Yes | N/A |
| **type** | Commit category | ✅ Yes | N/A |
| **scope** | Area of codebase affected | ❌ Optional | N/A |
| **subject** | Brief description | ✅ Yes | 50 characters |
| **body** | Detailed explanation | ❌ Optional | 72 characters per line |
| **footer** | References & breaking changes | ❌ Optional | N/A |

---

## Commit Types

| Icon | Type | Use for |
|------|------|---------|
| 📦 | **add** | New feature or capability |
| 🛠️ | **fix** | Bug fix |
| 🔃 | **refactor** | Restructuring code, no behavior change |
| ⚡ | **perf** | Performance improvement |
| 💫 | **style** | Formatting only, no logic change |
| 🧪 | **test** | Adding or correcting tests |
| 📄 | **document** | README, API docs, comments |
| 🏗️ | **build** | Build system, CI pipeline, project version |
| ⚙️ | **ci** | CI/CD configuration files and scripts |
| 🧹 | **chore** | Misc changes (deps, .gitignore, etc.) that aren't `upgrade` |
| 🖥️ | **ops** | Infrastructure, deployment, backup, recovery |
| ⏪ | **revert** | Reverting a previous commit |
| 🚀 | **release** | Cutting or preparing a release |
| 🗑️ | **remove** | Deleting code, files, or dead functionality |
| 🔼 | **upgrade** | Bumping a dependency version |

### 1. 📦 **add** - New Feature
Introduces a new feature or capability to the codebase.

```
📦 add(auth): add JWT token refresh mechanism
```

### 2. 🛠️ **fix** - Bug Fix
Fixes a bug in the existing code.

```
🛠️ fix(validation): correct email regex pattern
```

### 3. 🔃 **refactor** - Code Refactoring
Restructures code without changing functionality or fixing bugs.

```
🔃 refactor(api): simplify error handling logic
```

### 4. ⚡ **perf** - Performance Improvement
Improves code performance or application speed.

```
⚡ perf(database): optimize query with indexing
```

### 5. 💫 **style** - Code Style Changes
Formatting, missing semicolons, whitespace, etc. (no code logic changes).

```
💫 style(formatting): add missing semicolons in utils.js
```

### 6. 🧪 **test** - Test Changes
Adds missing tests or corrects existing test cases.

```
🧪 test(auth): add unit tests for login flow
```

### 7. 📄 **document** - Documentation Changes
Updates README, API docs, comments, or documentation files.

```
📄 document(readme): add installation instructions
```

### 8. 🏗️ **build** - Build System Changes
Changes affecting build system, CI pipeline, dependencies, or project version.

```
🏗️ build(webpack): upgrade webpack to v5
```

### 9. ⚙️ **ci** - CI/CD Configuration
Changes to CI/CD configuration files and scripts.

```
⚙️ ci(github-actions): add automated testing workflow
```

### 10. 🧹 **chore** - Miscellaneous Changes
Changes that don't affect source or test files (dependencies, .gitignore, etc.)
and aren't a version bump (use `upgrade` for that).

```
🧹 chore(deps): tidy up unused entries in .gitignore
```

### 11. 🖥️ **ops** - Operational Changes
Infrastructure, deployment, backup, recovery, and operational components.

```
🖥️ ops(docker): update production Dockerfile configuration
```

### 12. ⏪ **revert** - Revert Previous Commit
Reverts a previous commit.

```
⏪ revert: undo commit abc1234 (fix login redirect issue)
```

### 13. 🚀 **release** - Release
Cuts or prepares a release (version bump, changelog, tagging).

```
🚀 release(app): cut version 1.3.0
```

### 14. 🗑️ **remove** - Removal
Deletes code, files, or dead functionality outright.

```
🗑️ remove(legacy-auth): delete unused OAuth1 flow
```

### 15. 🔼 **upgrade** - Dependency Upgrade
Bumps a dependency to a newer version.

```
🔼 upgrade(deps): bump dio to 5.4.0
```

---

## Writing Guidelines

### ✅ Do's

- **Use imperative mood** - "add feature" not "added feature"
- **Capitalize the subject line** - Start with capital letter
- **Don't end with a period** - No period at end of subject
- **Separate subject from body** - Use blank line after subject
- **Limit subject to 50 characters** - Keep it concise
- **Wrap body at 72 characters** - Better readability in terminals
- **Use body to explain WHAT and WHY** - Not just HOW
- **Use scope when relevant** - Clarifies which part of code is affected
- **Reference issues** - Link related issues/PRs in footer

### ❌ Don'ts

- ❌ Don't use vague messages like "fix stuff" or "update code"
- ❌ Don't mix multiple features in one commit
- ❌ Don't use lowercase type prefix
- ❌ Don't end subject line with period
- ❌ Don't write multiple topics in one commit message
- ❌ Don't forget to mention breaking changes
- ❌ Don't omit the emoji, and don't mismatch it to the type

---

## Examples

```
📦 add(discovery): add paginated posts feed endpoint

Adds GET /api/posts with cursor pagination and the PostOut schema.
The feed is ordered newest first and excludes muted authors.

ClickUp: 007-1234 (https://app.clickup.com/t/abc123)
```

```
🛠️ fix(comments): count replies in post comment total

The total only counted top-level comments, so the feed showed a lower
number than the thread. Count with a single annotated query instead.
```

```
🔃 refactor(posts): move like toggling into a service

The router held the transaction logic. It now calls
posts.services.set_liked, which is idempotent and updates the counter
with F().
```

```
🧪 test(stories): cover unseen-first ordering
```

```
🔼 upgrade(deps): bump django-ninja to 1.7.1
```

## Commit Checklist

- [ ] `manage.py check` and `manage.py test` pass
- [ ] No pending model changes (`makemigrations --check --dry-run`)
- [ ] One logical change; subject ≤ 50 characters after the emoji
- [ ] No secrets, no `.env`, no `db.sqlite3`
