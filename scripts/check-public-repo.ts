#!/usr/bin/env bun
/**
 * Scans git-tracked files for secrets, personal paths, and forbidden content
 * before publishing the repository. Exits 0 on clean, 1 on findings.
 */

import { spawnSync } from "bun"

const FORBIDDEN_PATH_PATTERNS = [
  { pattern: /\.omo\//, label: ".omo/ directory" },
  { pattern: /\.impeccable\//, label: ".impeccable/ directory" },
  { pattern: /\.env$/i, label: ".env file" },
  { pattern: /login\.txt/i, label: "login.txt" },
  { pattern: /credentials/i, label: "credentials file" },
  { pattern: /id_rsa/i, label: "SSH key" },
  { pattern: /\.pem$/i, label: "PEM certificate/key" },
  { pattern: /\.key$/i, label: "private key" },
]

const FORBIDDEN_CONTENT_PATTERNS = [
  { pattern: /ghp_[A-Za-z0-9]{36,}/, label: "GitHub personal access token (ghp_)" },
  { pattern: /github_pat_[A-Za-z0-9_]+/, label: "GitHub fine-grained PAT (github_pat_)" },
  { pattern: /sk-[A-Za-z0-9]{20,}/, label: "Secret key prefix (sk-)" },
  { pattern: /AKIA[0-9A-Z]{16}/, label: "AWS access key (AKIA)" },
  { pattern: /C:\\\\Users\\\\hbgan/i, label: "Windows personal path (C:\\Users\\hbgan)" },
  { pattern: /C:\/Users\/hbgan/i, label: "Windows personal path (C:/Users/hbgan)" },
  { pattern: /[a-zA-Z0-9._%+-]+@(qq|163|126|sina|sohu)\.com/i, label: "Personal email (qq/163/126/sina/sohu)" },
  // Digit boundaries: a real phone number is a standalone 11-digit run.
  // Without them, any longer digit sequence (e.g. the golden-ratio constant
  // 0.6180339887498949, which contains 18033988749) would false-positive.
  { pattern: /(?<!\d)1[3-9]\d{9}(?!\d)/, label: "Chinese mobile phone number" },
]

// Job-strategy and company research material keywords (file-level check)
const FORBIDDEN_FILE_KEYWORDS = [
  "resume",
  "求职",
  "面试",
  "公司研究",
  "company-research",
  "job-strategy",
  "application-package",
]

async function main() {
  const cwd = process.cwd()
  console.log(`[check-public-repo] Scanning ${cwd}`)
  console.log(`[check-public-repo] Timestamp: ${new Date().toISOString()}`)
  console.log()

  // Get tracked files
  const lsResult = spawnSync(["git", "ls-files"], { cwd })
  if (lsResult.exitCode !== 0) {
    console.error("ERROR: git ls-files failed")
    process.exit(1)
  }
  const files = lsResult.stdout.toString().trim().split("\n").filter(Boolean)
  console.log(`[check-public-repo] ${files.length} tracked files`)
  console.log()

  let findings = 0

  // 1. Check file paths
  console.log("=== Path checks ===")
  for (const file of files) {
    for (const { pattern, label } of FORBIDDEN_PATH_PATTERNS) {
      if (pattern.test(file)) {
        console.log(`  FAIL [${label}]: ${file}`)
        findings++
      }
    }
    for (const kw of FORBIDDEN_FILE_KEYWORDS) {
      if (file.toLowerCase().includes(kw.toLowerCase())) {
        console.log(`  FAIL [keyword in path "${kw}"]: ${file}`)
        findings++
      }
    }
  }
  if (findings === 0) console.log("  All path checks passed")
  console.log()

  // 2. Check file contents
  console.log("=== Content checks ===")
  const binaryExts = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2", ".ttf", ".eot", ".pdf", ".zip", ".tar", ".gz"])
  const sourceExts = new Set([".ts", ".tsx", ".js", ".jsx", ".md", ".html", ".css", ".yml", ".yaml"])
  
  // Separate patterns: secrets should be checked everywhere, personal info only in source
  const secretPatterns = FORBIDDEN_CONTENT_PATTERNS.filter(p => 
    !p.label.includes("phone") && !p.label.includes("email")
  )
  const personalInfoPatterns = FORBIDDEN_CONTENT_PATTERNS.filter(p => 
    p.label.includes("phone") || p.label.includes("email")
  )
  
  let contentChecked = 0
  let sourceChecked = 0

  // Exclude the sanitizer script itself from content checks
  const skipContentChecks = new Set(["scripts/check-public-repo.ts"])
  
  for (const file of files) {
    const ext = file.slice(file.lastIndexOf(".")).toLowerCase()
    if (binaryExts.has(ext)) continue
    if (skipContentChecks.has(file)) {
      contentChecked++
      continue
    }

    let content: string
    try {
      content = await Bun.file(`${cwd}/${file}`).text()
    } catch {
      continue
    }

    // Check secrets in all text files
    for (const { pattern, label } of secretPatterns) {
      const match = content.match(pattern)
      if (match) {
        const lineNum = content.slice(0, match.index!).split("\n").length
        console.log(`  FAIL [${label}]: ${file}:${lineNum}`)
        console.log(`    Match: ${match[0].slice(0, 40)}...`)
        findings++
      }
    }

    // Check personal info only in source files
    if (sourceExts.has(ext)) {
      sourceChecked++
      for (const { pattern, label } of personalInfoPatterns) {
        const match = content.match(pattern)
        if (match) {
          const lineNum = content.slice(0, match.index!).split("\n").length
          console.log(`  FAIL [${label}]: ${file}:${lineNum}`)
          console.log(`    Match: ${match[0].slice(0, 40)}...`)
          findings++
        }
      }
    }
  }
  console.log(`  Secrets checked in ${contentChecked} text files`)
  console.log(`  Personal info checked in ${sourceChecked} source files`)
  if (findings === 0) console.log("  All content checks passed")
  console.log()

  // 3. Check .gitignore exists and covers key patterns
  console.log("=== .gitignore checks ===")
  const gitignoreExists = await Bun.file(`${cwd}/.gitignore`).exists()
  if (!gitignoreExists) {
    console.log("  FAIL: .gitignore missing")
    findings++
  } else {
    const gitignore = await Bun.file(`${cwd}/.gitignore`).text()
    const required = [".omo", ".impeccable", "node_modules", "dist", ".env"]
    for (const entry of required) {
      if (!gitignore.includes(entry)) {
        console.log(`  WARN: .gitignore does not mention "${entry}"`)
      }
    }
    console.log("  .gitignore exists")
  }
  console.log()

  // Summary
  console.log("=== Summary ===")
  if (findings > 0) {
    console.log(`FAILED: ${findings} finding(s) found. Do NOT push.`)
    process.exit(1)
  } else {
    console.log("PASSED: No forbidden content found in tracked files.")
    process.exit(0)
  }
}

main().catch((err) => {
  console.error("Script error:", err)
  process.exit(1)
})
