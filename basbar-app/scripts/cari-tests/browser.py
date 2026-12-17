from playwright.sync_api import sync_playwright
from pathlib import Path
import os, subprocess, tempfile, zipfile
from xml.etree import ElementTree
os.chdir(Path(__file__).resolve().parents[2])
tmp=tempfile.TemporaryDirectory()
bundle=Path(tmp.name)/"bundle.js"
subprocess.run(["node","scripts/cari-tests/bundle.cjs",str(bundle)],check=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox'])
 p=b.new_page();p.set_default_timeout(6000);errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('https://test.invalid/',lambda r:r.fulfill(content_type='text/html',body='<main id="root"></main>'));p.goto('https://test.invalid/')
 p.add_style_tag(path='src/app/trade.css');p.add_script_tag(path=str(bundle))
 d={k:[] for k in 'accounts projects stock journal bills linked banks people shares alloc payments docs'.split()};d.update(write=True,bankNames=['Örnek Banka'],parties=[dict(code='C',name='Örnek Cari')],cards=[],meta={})
 d['journal']=[dict(id='j1',day='2026-01-01',ref='F1',dr='X',cr='C',amount='40.00',currency='TRY',description='Test kayıt',kind='credit')]
 p.evaluate('d=>window.fixture=d',d);p.evaluate('mount(0)');p.get_by_text('Örnek Cari',exact=True).first.dblclick()
 p.get_by_role('button',name='Açık Faturalar',exact=True).click();assert p.get_by_text('Ödeme veya tahsilatı faturaya bağla').is_visible()
 p.get_by_role('button',name='Cari Bilgileri',exact=True).click();p.get_by_role('button',name='Kartı düzenle').click()
 for label in ['Vergi ve resmî bilgiler','İletişim','Adres','Banka bilgileri','Finansal bilgiler']:p.get_by_role('button',name=label,exact=True).click()
 p.keyboard.press('Escape');p.get_by_role('button',name='Ödeme',exact=True).click();assert p.get_by_label('Cari kodu',exact=True).input_value()=='C';p.keyboard.press('Escape');p.keyboard.press('Escape')
 p.get_by_role('button',name='Cari Kart Raporları',exact=True).click()
 for i in range(13):p.get_by_label('Cari raporu').select_option(str(i))
 p.get_by_label('Cari raporu').select_option('1')
 for label in ['PDF','Excel']:
  with p.expect_download() as event:p.get_by_role('button',name=label,exact=True).click()
  path=tmp.name+'/cari-check.'+('pdf' if label=='PDF' else 'xlsx');event.value.save_as(path);assert Path(path).stat().st_size>1000
 assert "40,00" in p.locator("section.trade").inner_text()
 pdf=subprocess.check_output(["pdftotext","-layout",tmp.name+"/cari-check.pdf","-"],text=True)
 assert any("Genel net bakiye" in line and "40,00" in line for line in pdf.splitlines())
 with zipfile.ZipFile(tmp.name+"/cari-check.xlsx") as f:
  xml=ElementTree.fromstring(f.read("xl/worksheets/sheet1.xml")); rows=xml.findall(".//{*}row")
  assert any("Genel net bakiye" in "".join(r.itertext()) and any(v.text=="40" for v in r.findall(".//{*}v")) for r in rows)
 assert not errors,errors
 print('Cari detay, 6 sekmeli kart, ön seçili ödeme, 13 rapor ve PDF/XLSX indirme geçti.')
