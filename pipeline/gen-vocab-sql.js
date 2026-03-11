const fs = require('fs');
const path = require('path');

const filesDir = path.join(__dirname, '..', 'files');
const outputPath = path.join(__dirname, 'output', 'vocab_inserts.sql');

const wordMap = new Map();

function escapeSql(str) {
  return str.replace(/'/g, "''");
}

function addWord(word, definition, difficulty, source) {
  word = word.toLowerCase().trim();
  if (!word || !definition) return;
  // Skip words with weird chars or too short
  if (word.length < 2) return;
  const existing = wordMap.get(word);
  if (existing) {
    if (definition.length > existing.definition.length) {
      existing.definition = definition;
    }
  } else {
    wordMap.set(word, { definition, difficulty_tier: difficulty, source });
  }
}

function parsePipeLines(content, difficulty, source) {
  const lines = content.split(/\r?\n/);
  let count = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('=') || trimmed.startsWith('-') || trimmed.startsWith('Source:') || trimmed.startsWith('NOTE:') || trimmed.startsWith('Format:')) continue;
    if (!trimmed.includes('|')) continue;
    const pipeIdx = trimmed.indexOf('|');
    const word = trimmed.substring(0, pipeIdx).trim();
    const def = trimmed.substring(pipeIdx + 1).trim();
    if (!word || !def) continue;
    if (/^\d+\./.test(word)) continue;
    if (/^[A-Z\s]{10,}$/.test(word)) continue;
    addWord(word, def, difficulty, source);
    count++;
  }
  return count;
}

// 1. Barron's 333 -> common
const barrons = fs.readFileSync(path.join(filesDir, 'barrons_333_words.txt'), 'utf-8');
const c1 = parsePipeLines(barrons, 'common', 'barrons_333');

// 2. Manhattan Essential -> common
const manEss = fs.readFileSync(path.join(filesDir, 'manhattan_500_essential_words.txt'), 'utf-8');
const c2 = parsePipeLines(manEss, 'common', 'manhattan_essential');

// 3. Manhattan Advanced -> advanced
const manAdv = fs.readFileSync(path.join(filesDir, 'manhattan_500_advanced_words.txt'), 'utf-8');
const c3 = parsePipeLines(manAdv, 'advanced', 'manhattan_advanced');

// 4. Magoosh - need section awareness
const magooshContent = fs.readFileSync(path.join(filesDir, 'magoosh_gre_vocabulary.txt'), 'utf-8');
const magooshLines = magooshContent.split(/\r?\n/);
let magooshSection = null;
let c4 = 0;
for (const line of magooshLines) {
  const trimmed = line.trim();
  if (/BASIC\s+WORDS/i.test(trimmed)) { magooshSection = 'basic'; continue; }
  if (/COMMON.*WORDS/i.test(trimmed)) { magooshSection = 'common'; continue; }
  if (/ADVANCED\s+WORDS/i.test(trimmed)) { magooshSection = 'advanced'; continue; }
  if (!trimmed || trimmed.startsWith('=') || trimmed.startsWith('#') || trimmed.startsWith('Source:') || trimmed.startsWith('Organized') || trimmed.startsWith('Format:')) continue;
  if (!trimmed.includes('|')) continue;
  const pipeIdx = trimmed.indexOf('|');
  const word = trimmed.substring(0, pipeIdx).trim();
  const def = trimmed.substring(pipeIdx + 1).trim();
  if (!word || !def) continue;
  addWord(word, def, magooshSection || 'common', 'magoosh');
  c4++;
}

// 5. GregMAT - groups 1-15 common, 16-32 advanced
const gregContent = fs.readFileSync(path.join(filesDir, 'gregmat_vocabulary.txt'), 'utf-8');
const gregLines = gregContent.split(/\r?\n/);
let gregGroup = 0;
let c5 = 0;
let inMeaningGroups = false;
for (const line of gregLines) {
  const trimmed = line.trim();
  if (/^##\s+MEANING\s+GROUP/i.test(trimmed) || /^#\s+PART\s+2/i.test(trimmed)) { inMeaningGroups = true; continue; }
  if (inMeaningGroups) continue;
  const groupMatch = trimmed.match(/^##\s+GROUP\s+(\d+)/i);
  if (groupMatch) { gregGroup = parseInt(groupMatch[1]); continue; }
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('=')) continue;
  if (!trimmed.includes('|')) continue;
  const pipeIdx = trimmed.indexOf('|');
  const word = trimmed.substring(0, pipeIdx).trim();
  const def = trimmed.substring(pipeIdx + 1).trim();
  if (!word || !def) continue;
  const difficulty = gregGroup <= 15 ? 'common' : 'advanced';
  addWord(word, def, difficulty, 'gregmat');
  c5++;
}

// 6. Manhattan Review - mixed formats
const manRevContent = fs.readFileSync(path.join(filesDir, 'manhattan_review_flashcards.txt'), 'utf-8');
const manRevLines = manRevContent.split(/\r?\n/);
let c6 = 0;
for (const line of manRevLines) {
  const trimmed = line.trim();
  if (!trimmed) continue;
  if (trimmed.startsWith('=') || trimmed.startsWith('-') || trimmed.startsWith('Source:') || trimmed.startsWith('NOTE:') || trimmed.startsWith('The ') || trimmed.startsWith('Each ') || trimmed.startsWith('To ') || trimmed.startsWith('https:')) continue;
  if (/^[A-Z\s]{10,}$/.test(trimmed)) continue;
  if (/^(BASIC|MEDIUM|TRICKY|ADDITIONAL|COMMON)\s/i.test(trimmed)) continue;

  // Numbered format: "1. Word - definition"
  const numberedMatch = trimmed.match(/^\d+\.\s+([A-Za-z]+(?:\s[a-z]+)?)\s+-\s+(.+)$/);
  if (numberedMatch) {
    addWord(numberedMatch[1], numberedMatch[2], 'common', 'manhattan_review');
    c6++;
    continue;
  }

  // "Word - definition" format (after ADDITIONAL section)
  const dashMatch = trimmed.match(/^([A-Z][a-z]+(?:\s[a-z]+)?)\s+-\s+(.+)$/);
  if (dashMatch) {
    addWord(dashMatch[1], dashMatch[2], 'common', 'manhattan_review');
    c6++;
    continue;
  }
}

// Generate SQL
const words = Array.from(wordMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
const BATCH_SIZE = 100;

let sql = '-- AXIOM Vocabulary INSERT statements\n';
sql += '-- Auto-generated from 6 GRE vocabulary source files\n';
sql += '-- Total unique words: ' + words.length + '\n';
sql += '-- Generated: ' + new Date().toISOString() + '\n\n';

for (let i = 0; i < words.length; i += BATCH_SIZE) {
  const batch = words.slice(i, i + BATCH_SIZE);
  sql += 'INSERT INTO vocabulary (word, definition, difficulty_tier, source) VALUES\n';
  const rows = batch.map(([word, data]) => {
    return "  ('" + escapeSql(word) + "', '" + escapeSql(data.definition) + "', '" + data.difficulty_tier + "', '" + data.source + "')";
  });
  sql += rows.join(',\n') + '\n';
  sql += 'ON CONFLICT (word) DO NOTHING;\n\n';
}

sql += 'SELECT COUNT(*) as total_vocab FROM vocabulary;\n';

fs.writeFileSync(outputPath, sql, 'utf-8');

// Stats
const tierCounts = {};
const sourceCounts = {};
for (const [w, data] of wordMap) {
  tierCounts[data.difficulty_tier] = (tierCounts[data.difficulty_tier] || 0) + 1;
  sourceCounts[data.source] = (sourceCounts[data.source] || 0) + 1;
}

console.log('Parsed counts: Barrons=' + c1 + ' ManEss=' + c2 + ' ManAdv=' + c3 + ' Magoosh=' + c4 + ' GregMAT=' + c5 + ' ManRev=' + c6);
console.log('Total unique words: ' + words.length);
console.log('By tier: ' + JSON.stringify(tierCounts));
console.log('By source: ' + JSON.stringify(sourceCounts));
console.log('Output: ' + outputPath);
