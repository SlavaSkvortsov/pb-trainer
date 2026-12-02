"""Скачивает вопросы и правильные ответы с tests24.ru -> questions.js
Запуск: python3 scrape.py   (сырые страницы кешируются в raw/)"""
import html, json, os, re, time, urllib.parse, urllib.request

TESTS = {1004: 22, 895: 23}  # test id -> число билетов
UA = {'User-Agent': 'Mozilla/5.0'}
RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw')


def fetch(url, data=None):
    req = urllib.request.Request(url, data, UA)
    time.sleep(0.5)
    return urllib.request.urlopen(req, timeout=30).read().decode('utf-8', 'replace')


def cached(name, fn):
    p = os.path.join(RAW, name)
    if not os.path.exists(p):
        text = fn()
        open(p, 'w', encoding='utf-8').write(text)
    return open(p, encoding='utf-8').read()


def clean(s):  # оставляем <img>/<sub>/<sup>, остальное в текст
    s = re.sub(r'<(?!/?(img|sub|sup)\b)[^>]+>', '', s)
    s = re.sub(r'src="/', 'src="https://tests24.ru/', s)
    return re.sub(r'\s+', ' ', html.unescape(s) if '<' not in s else s).strip()


def ticket(test, bil):
    page = cached(f'{test}_{bil}.html', lambda: fetch(f'https://tests24.ru/?iter=4&bil={bil}&test={test}'))
    form = page[page.find('<form'):page.rfind('</form')]
    ids = re.findall(r'name="q\d+" value ="(\d+)"', form)

    def submit():
        data = []
        for n, qid in enumerate(ids, 1):
            data.append((f'q{n}', qid))
            # radio: name=qid value=id ответа; checkbox: name=a<id ответа> value=1
            m = re.search(r'name="([^"]+)" id="%s\d"[^>]*value="(\d+)"' % qid, form)
            data.append((m.group(1), m.group(2)))
        data += [('Width', ''), ('iter', '5'), ('bil', str(bil)), ('test', str(test))]
        return fetch('https://tests24.ru/', urllib.parse.urlencode(data).encode())

    res = cached(f'{test}_{bil}_res.html', submit)
    blocks = re.findall(r'<div class="flex-shrink-1 card shadow">(.*?)</div></div></div>', res, re.S)
    assert len(blocks) == len(ids), (test, bil, len(blocks), len(ids))
    out = []
    for qid, b in zip(ids, blocks):
        q = re.search(r'\d+\)</b>(.*?)</i></span><div class="list-group">', b, re.S).group(1)
        opts = re.findall(r'<label[^>]*><input[^>]*>(?:<span( class="ch\d+")?>)?(.*?)(?:</span>)?</label>', b, re.S)
        # ch01 = правильный, ch31 = выбранный неправильный
        o = [clean(t) for _, t in opts]
        c = [i for i, (cls, _) in enumerate(opts) if 'ch01' in cls]
        assert o and c, (test, bil, qid, b[:300])
        out.append({'id': int(qid), 't': bil, 'q': clean(q), 'o': o, 'c': c})
    return out


if __name__ == '__main__':
    os.makedirs(RAW, exist_ok=True)
    db = {}
    for test, n in TESTS.items():
        idx = cached(f'{test}.html', lambda: fetch(f'https://tests24.ru/?iter=3&test={test}'))
        title = html.unescape(re.search(r'<title>(.*?) / Выбор', idx).group(1))
        qs = list({q['id']: q for b in range(n, 0, -1) for q in ticket(test, b)}.values())  # без дублей
        qs.sort(key=lambda q: (q['t'], q['id']))
        db[test] = {'title': title, 'questions': qs}
        multi = sum(len(q['c']) > 1 for q in qs)
        print(test, title, '| вопросов:', len(qs), '| уникальных id:', len({q['id'] for q in qs}),
              '| с несколькими ответами:', multi, '| вариантов:', sum(len(q['o']) for q in qs), '| с картинками:', sum('<img' in json.dumps(q) for q in qs))
    out = os.path.join(os.path.dirname(RAW), 'questions.js')
    open(out, 'w', encoding='utf-8').write('window.TESTS = ' + json.dumps(db, ensure_ascii=False, indent=1) + ';\n')
