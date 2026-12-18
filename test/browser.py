import argparse,json,os,pathlib
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('html',nargs='?',default='Seamproof.html')
parser.add_argument('--axe',required=True)
parser.add_argument('--shot')
args=parser.parse_args()
html=pathlib.Path(args.html).resolve().as_uri()
count=0; errors=[]; outbound=[]
def check(condition,message):
    global count
    assert condition,message
    count+=1
def text(page,id):
    return page.locator('#'+id).inner_text()
def export(page,button):
    with page.expect_download() as result:
        page.locator('#'+button).click()
    return result.value.path().read_bytes()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True,
      args=['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking'])
    context=browser.new_context(offline=True,accept_downloads=True,viewport={'width':1420,'height':970})
    page=context.new_page()
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda q:outbound.append(q.url) if q.url.startswith(('http:','https:')) else None)
    page.goto(html)
    check(page.title()=='Seamproof · Offline text diff','title')
    check(text(page,'totalChange')=='7','seven changes')
    check(text(page,'formatCount')=='6','six format-only changes')
    check(text(page,'textCount')=='1','visible change')
    check(text(page,'sameCount')=='17','unchanged count')
    check(text(page,'afterMetrics').endswith('20 LF / 2 CRLF / 1 CR / 1 no EOL'),'exact distribution')
    check('2 CRLF' in text(page,'afterMetrics') and '1 CR / 1 no EOL' in text(page,'afterMetrics'),'exact mixed endings')
    check(page.get_by_role('button',name='Aligned line 3: Format only').get_attribute('aria-current')=='true','first format row')
    check(text(page,'rightContent').endswith('CRLF'),'inspect default CRLF')
    page.get_by_role('button',name='Aligned line 4: Text changed').click()
    check(text(page,'tag')=='Text changed','inspect meaningful edit')
    check('07:30' in text(page,'leftContent') and '07:00' in text(page,'rightContent'),'both values')
    page.locator('#filter').select_option('format')
    check(page.locator('.row').count()==6,'six filtered buttons')
    page.locator('#stepNext').click()
    check(text(page,'tag')=='Format only','filter navigation')
    page.get_by_role('button',name='Aligned line 17: Format only').click()
    check('NBSP' in text(page,'rightContent'),'invisible glyph')
    page.locator('#reveal').uncheck()
    check('·' not in text(page,'rightContent') and 'NBSP' in text(page,'rightContent'),'space option')
    page.locator('#reveal').check()
    report=json.loads(export(page,'report'))
    check(len(report['changes'])==7,'report exact number')
    check('kiosk' not in json.dumps(report) and 'Dockside' not in json.dumps(report),'no contents in report')
    normal=export(page,'exportCopy')
    check(b'\r' not in normal and not normal.endswith(b'\n'),'normalizes line endings only')
    check('\u00a0'.encode() in normal and b'18:00 \n' in normal,'preserve spaces and NBSP')
    page.locator('#exportTarget').select_option('CRLF')
    check(export(page,'exportCopy')==normal.replace(b'\n',b'\r\n'),'CRLF export')
    if args.shot:
        page.locator('#demo').click();page.goto(html)
        page.screenshot(path=args.shot,type='png')
    before=b'\xef\xbb\xbfx\r\ny\rZ'
    after=b'x\ny\r\nZ\r\n'
    def upload(id,name,payload):
        page.locator('#'+id+'File').set_input_files({'name':name,'mimeType':'application/octet-stream','buffer':payload})
    upload('before','private-before.txt',before)
    page.wait_for_function("document.querySelector('#beforeOrigin').textContent.includes('private-before')")
    upload('after','private-after.txt',after)
    page.wait_for_function("document.querySelector('#afterOrigin').textContent.includes('private-after')")
    check('BOM present' in text(page,'bomNote'),'BOM change')
    fixture=json.loads(export(page,'report'))
    check(fixture['bomChanged'] and fixture['right']['endings']=={'LF':1,'CRLF':2,'CR':0,'none':0},'preserved uploaded endings')
    check('private-' not in json.dumps(fixture),'file names omitted')
    page.locator('#exportTarget').select_option('CRLF')
    check(export(page,'exportCopy')==b'x\r\ny\r\nZ\r\n','repair file bytes')
    upload('after','invalid.txt',b'\xff\x38')
    page.wait_for_function("document.querySelector('#notice').textContent.includes('not valid UTF-8')")
    check('private-after' in text(page,'afterOrigin'),'invalid input preserves earlier source')
    page.locator('#after').fill('<img src=x onerror=alert(3)> Lorem')
    check(page.locator('#report').is_disabled(),'stale report guarded')
    check('browser line endings' in text(page,'afterOrigin'),'edit exits exact mode')
    page.locator('#compare').click()
    i=page.locator('.row.text').first
    if not i.count():
        page.locator('#filter').select_option('all');i=page.locator('.row.text').first
    i.click()
    check('<img src=x onerror=alert(3)>' in text(page,'rightContent').replace('·',' '),'markup escaped as plain text')
    check(page.locator('img').count()==0,'no loaded image from source')
    page.locator('#clear').click()
    check(page.locator('#workspace').is_hidden(),'clear state')
    check(page.locator('#before').evaluate('(x)=>x===document.activeElement'),'clear focuses input')
    page.locator('#before').fill('\n'.join('row '+str(i) for i in range(1201)))
    page.locator('#compare').click()
    check('1,200' in text(page,'notice'),'line limit')
    page.locator('#demo').click()
    widths=[320,340,360,375,390,414,480,550,640,670,671,720,768,820,900,901,1024,1280,1420,1600,1920]
    for w in widths:
        page.set_viewport_size({'width':w,'height':900})
        check(page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),f'no page overflow {w}')
        check(page.locator('#notice').is_visible(),f'status visible {w}')
    page.add_script_tag(path=args.axe)
    for w in [320,375,414,550,670,671,768,900,1024,1420,1920]:
        page.set_viewport_size({'width':w,'height':900})
        violations=page.evaluate("async () => (await axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(x=>[x.id,x.nodes.map(n=>n.target)])")
        check(not violations,f'axe at {w}: {violations}')
    page.locator('#compare').focus();page.keyboard.press('Enter')
    check('Compared 24 before and 24 after lines.'==text(page,'notice'),'keyboard comparison')
    touch=browser.new_context(offline=True,viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    mobile=touch.new_page()
    mobile.on('pageerror',lambda e:errors.append(str(e)))
    mobile.on('request',lambda q:outbound.append(q.url) if q.url.startswith(('http:','https:')) else None)
    mobile.goto(html);mobile.get_by_role('button',name='Aligned line 3: Format only').tap()
    check(text(mobile,'tag')=='Format only','touch select')
    check(not errors,errors);check(not outbound,outbound)
    browser.close()
print(f'{count} offline Chromium checks, {len(widths)} widths, 11 axe scans, 5 downloaded artifacts, 0 HTTP requests.')
