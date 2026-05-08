const fs = require('fs');
const path = require('path');
const ini = require('ini');

async function main() {
  const configPath = path.resolve(__dirname, '../config.ini');
  if (!fs.existsSync(configPath)) {
    console.error('config.ini not found:', configPath);
    process.exit(1);
  }

  const config = ini.parse(fs.readFileSync(configPath, 'utf-8'));
  const logicName = config?.analyzer?.logic;
  if (!logicName) {
    console.error('config.ini에 [analyzer] logic 항목이 없습니다.');
    process.exit(1);
  }

  const logicPath = path.join(__dirname, 'logics', logicName, 'index.js');
  if (!fs.existsSync(logicPath)) {
    console.error(`분석 로직을 찾을 수 없습니다: ${logicPath}`);
    process.exit(1);
  }

  const xlsxDir = path.resolve(__dirname, '..', config?.analyzer?.xlsxDir ?? './data');
  if (!fs.existsSync(xlsxDir)) {
    console.error('xlsx 폴더가 없습니다:', xlsxDir);
    process.exit(1);
  }

  const xlsxFiles = fs.readdirSync(xlsxDir)
    .filter(f => f.endsWith('.xlsx'))
    .map(f => path.join(xlsxDir, f));

  if (xlsxFiles.length === 0) {
    console.warn('xlsx 파일이 없습니다:', xlsxDir);
  }

  console.log(`[${logicName}] ${xlsxFiles.length}개 파일 분석 중...`);
  const { analyze } = require(logicPath);
  const cacheData = await analyze(xlsxFiles, config);

  const cacheDir = path.resolve(__dirname, '..', config?.analyzer?.cacheDir ?? './cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const outPath = path.join(cacheDir, 'cache.json');
  fs.writeFileSync(outPath, JSON.stringify(cacheData, null, 2), 'utf-8');
  console.log('캐시 저장 완료:', outPath);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
