import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = (name) => readFileSync('public/' + name, 'utf8');
const data = (name, mime) =>
  'data:' +
  mime +
  ';base64,' +
  readFileSync('public/assets/' + name).toString('base64');
const logo = data('mark.svg', 'image/svg+xml');
const css = read('studio.css').replace(
  '/assets/dm-sans.woff2',
  data('dm-sans.woff2', 'font/woff2'),
);
const licenses = ['dm-sans', 'lucide']
  .map((name) => read('assets/' + name + '-license.txt'))
  .join('\n');
const staticPage = (name) =>
  read(name)
    .replace(/<link rel="preload".*?>/g, '')
    .replaceAll('/assets/mark.svg', logo)
    .replace(
      /<link rel="stylesheet" href="\/studio.css" *\/?>/,
      () => '<style>' + css + '</style>',
    )
    .replace('</head>', () => '<!--\n' + licenses + '\n--></head>');
const example = staticPage('example.html');
const leadExample = staticPage('lead-example.html');
const symbols = read('assets/icons.svg')
  .replace('<svg ', '<svg width="0" height="0" style="position:absolute" ')
  .replaceAll(' id="', ' id="glyph-');
const inline = (script) =>
  '<script>' + script.replaceAll('</script', '<\\/script') + '</script>';
const studio = read('studio.js')
  .replace(/^const preview = .*$/m, 'const preview = true;')
  .replace(
    /^const preset = .*$/m,
    () => 'const preset = Promise.resolve(' + read('covera.json') + ');',
  )
  .replaceAll('/assets/icons.svg#', '#glyph-')
  .replace("'Sign in'", "'Reset demo'")
  .replace("'Exit demo'", "'Reset demo'");
const fixtures = read('demo.js').replaceAll(
  'location.origin',
  "'https://demo.example'",
);
const html = staticPage('admin.html')
  .replace(
    '<head>',
    `<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; frame-src 'self' about:; connect-src 'none'; form-action 'none'; base-uri 'none'">`,
  )
  .replace('<body>', () => '<body>' + symbols)
  .replace('<script src="/studio.js"></script>', () =>
    inline(
      'const leadSampleURL=URL.createObjectURL(new Blob(['+JSON.stringify(leadExample)+'],{type:"text/html"}));\n'+
      'const sampleURL=URL.createObjectURL(new Blob([' +
        JSON.stringify(example) +
        '],{type:"text/html"}));\n' +
        studio,
    ),
  )
  .replace('<script src="/demo.js"></script>', () => inline(fixtures))
  .replaceAll("'/lead-example'", 'leadSampleURL')
  .replaceAll("'/example'", 'sampleURL')
  .replaceAll(/location\.assign\('\/admin(?:\?demo)?'\)/g, 'location.reload()')
  .replace(
    /async function api\(path, opts = \{\}\) \{[\s\S]*?\n\}/,
    'async function api(path,opts={}) { return demoRequest(path,opts); }',
  );
if (html.includes('fetch(') || !html.includes('const preview = true;'))
  throw Error('Cannot verify offline isolation');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/Covera-demo.html', html);
writeFileSync('dist/Covera-example.html', example);
writeFileSync('dist/Covera-lead-example.html',leadExample);
