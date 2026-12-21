"""Parse checked-in HTML/scripts without executing application code."""
from html.parser import HTMLParser
from pathlib import Path
import json
import subprocess
import tempfile

ROOT=Path(__file__).resolve().parents[1]
class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.block=None
        self.kind=""
        self.scripts=[]
        self.json_count=0
    def handle_starttag(self,tag,attrs):
        if tag=="script":
            attrs=dict(attrs)
            self.block=None if "src" in attrs else []
            self.kind=(attrs.get("type") or "").strip().lower()
    def handle_data(self,data):
        if self.block is not None:self.block.append(data)
    def handle_endtag(self,tag):
        if tag=="script" and self.block is not None:
            source="".join(self.block)
            if self.kind=="application/ld+json":
                json.loads(source)
                self.json_count+=1
            elif self.kind in ("","text/javascript","application/javascript","module"):
                self.scripts.append((source,".mjs" if self.kind=="module" else ".js"))
            self.block=None

parser=Scripts()
parser.feed((ROOT/"index.html").read_text(encoding="utf-8"))
assert parser.scripts, "No inline scripts found"
with tempfile.TemporaryDirectory() as d:
    for index,(source,ext) in enumerate(parser.scripts):
        file=Path(d)/("inline-"+str(index)+ext)
        file.write_text(source,encoding="utf-8")
        subprocess.run(["node","--check",str(file)],check=True)
files=[ROOT/name for name in ("nahtive-analytics.js","seo-library.js","seo-listening.js")]+list((ROOT/"mobile").glob("*.cjs"))+list((ROOT/"src").rglob("*.js"))
for file in files:
    subprocess.run(["node","--check",str(file)],check=True)
print(f"Passed syntax checks: {len(parser.scripts)} inline JS, {parser.json_count} JSON-LD, {len(files)} separate scripts.")
