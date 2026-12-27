# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.69.1", "skia-pathops==0.9.2"]
# ///
"""Build a static VS Code product theme from 16-unit drawings."""
import argparse
import io
import json
from pathlib import Path

import pathops
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path

ROOT = Path(__file__).parent
EM = 1024
ASCENT = 896
FONT = "jetcode-icons"
glyphs = {".notdef": TTGlyphPen(None).glyph()}
cmap = {}
definitions = {}


def draw(ids, line="", fill="", width=1.3):
    """Expand round strokes and merge overlaps before converting to TrueType."""
    shape = pathops.Path()
    if line:
        parse_path(line, shape.getPen())
        shape.stroke(width, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
        shape.convertConicsToQuads(0.01)
        shape = pathops.simplify(shape)
    if fill:
        body = pathops.Path()
        parse_path(fill, body.getPen())
        shape = pathops.op(shape, body, pathops.PathOp.UNION)
    x, y, right, bottom = shape.bounds
    if not (0 <= x < right <= 16 and 0 <= y < bottom <= 16):
        raise ValueError((ids, shape.bounds))
    pen = TTGlyphPen(None)
    shape.draw(TransformPen(Cu2QuPen(pen, 0.6), (64, 0, 0, -64, 0, ASCENT)))
    names = ids.split()
    code = 0xE000 + len(cmap)
    cmap[code] = names[0]
    glyphs[names[0]] = pen.glyph()
    for name in names:
        if name in definitions:
            raise ValueError(f"Duplicate icon {name}")
        definitions[name] = {"fontCharacter": f"\\{code:04x}"}


def circle(x, y, r):
    return f"M{x-r} {y}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0Z"


def box(x, y, w, h, r=1):
    return (f"M{x+r} {y}h{w-2*r}q{r} 0 {r} {r}v{h-2*r}q0 {r} {-r} {r}"
            f"h{2*r-w}q{-r} 0 {-r} {-r}v{2*r-h}q0 {-r} {r} {-r}Z")


def dots(*points, r=1):
    return "".join(circle(x, y, r) for x, y in points)


# Workspace. Soft corners, short open seams and round connection points.
folder = "M1.5 5.7V3.9Q1.5 2.6 2.8 2.6H6L8 4.7H13.2Q14.5 4.7 14.5 6V12Q14.5 13.4 13.1 13.4H2.9Q1.5 13.4 1.5 12V5.7H5.4"
draw("files explorer-view-icon folder", folder)
draw("folder-opened", "M1.5 11V4Q1.5 2.7 2.8 2.7H6L8 4.6H13V5M1.5 13.3L3.7 7.3H15L12.9 13.3Z")
draw("file", "M3 2Q3 1.5 4 1.5H9.2L13 5.3V13.5Q13 14.5 12 14.5H4Q3 14.5 3 13.5ZM9 2V5.5H12.5")
draw("new-file", "M7 2H10L14 6V13.5Q14 14.5 13 14.5H5Q4 14.5 4 13.5V10M10 2V6H14M1 5H7M4 2V8")
draw("new-folder", "M1.5 10V12Q1.5 13.4 3 13.4H13Q14.5 13.4 14.5 12V6Q14.5 4.7 13 4.7H9.5L7.5 2.6M1 5H7M4 2V8")
draw("search search-view-icon search-compact", circle(6.7,6.7,4.95)+"M10.3 10.3L14.2 14.2")
draw("source-control source-control-view-icon git-branch git-branch-compact",
     dots((3.75,3.2),(3.75,12.8),(12.3,4.3),r=1.85)+"M3.75 5.1V10.9M12.3 6.2C12.3 11 5.8 7 3.75 11")
draw("extensions extensions-view-icon", box(1.7,2.4,5,5)+box(1.7,9.5,5,5)+box(8.8,9.5,5,5)+"M11.5 1L15 4.5L11.5 8L8 4.5Z",width=1.2)
draw("beaker test-view-icon", "M5.5 1.7H10.5M6.5 2V6.4L2.5 12.5Q1.6 14.3 3.7 14.3H12.3Q14.4 14.3 13.5 12.5L9.5 6.4V2M5 9.5H11",circle(8,11.8,.72))
draw("account accounts-view-bar-icon", circle(8,8,6.65)+circle(8,6.1,2.2)+"M3.6 12.7Q4.5 10 8 10Q11.5 10 12.4 12.7",width=1.2)
draw("settings-gear gear settings-view-bar-icon debug-configure notifications-configure",
     "M6.6 1.2H9.4L10 3L11.5 3.8L13.4 3.5L14.8 6L13.4 7.4V8.8L14.7 10.1L13.3 12.5L11.4 12.2L10 13L9.4 14.8H6.6L6 13L4.6 12.2L2.7 12.5L1.3 10.1L2.6 8.8V7.4L1.2 6L2.6 3.5L4.5 3.8L6 3Z"+circle(8,8,2.4),width=1.18)
draw("settings", "M1.5 4.5H4M8 4.5H14.5M1.5 11.5H8M12 11.5H14.5"+dots((6,4.5),(10,11.5),r=1.9))
draw("layout configure-layout-icon",box(1.6,1.8,4.4,12.4)+box(8.5,1.8,5.9,5)+box(8.5,9.2,5.9,5))
frame = box(1.5,2.1,13,11.8,1.4)
draw("split-horizontal",frame+"M8 2.4V13.7")
draw("split-vertical",frame+"M1.8 8H14.2")
for side, seam, pane in [
    ("left","M6 2.4V13.6",box(2,2.6,3.7,10.8,.4)),
    ("right","M10 2.4V13.6",box(10.3,2.6,3.7,10.8,.4)),
    ("bottom","M2 9.5H14",box(2,9.8,12,3.6,.4)),
]:
    key = "layout-panel" if side=="bottom" else "layout-sidebar-"+side
    draw(key+" panel-"+side,frame+seam,pane)
    draw(key+"-off",frame+seam)
draw("terminal terminal-view-icon",frame+"M4.3 5.5L7 8L4.3 10.5M8.8 10.5H11.7")
draw("remote","M5 2L11 8L5 14M1.5 4.5L5 8L1.5 11.5")
draw("bracket","M6 1.7Q3.5 1.7 3.5 4.3V6Q3.5 8 1.5 8Q3.5 8 3.5 10V11.7Q3.5 14.3 6 14.3M10 1.7Q12.5 1.7 12.5 4.3V6Q12.5 8 14.5 8Q12.5 8 12.5 10V11.7Q12.5 14.3 10 14.3")

# Navigation, editing and structural controls.
for direction, arrow, chevron, aliases in [
    ("left","M14 8H2M7 3L2 8L7 13","M10 3.8L5.8 8L10 12.2",""),
    ("right","M2 8H14M9 3L14 8L9 13","M6 3.8L10.2 8L6 12.2","view-pane-container-collapsed folding-collapsed folding-manual-collapsed find-collapsed"),
    ("up","M8 14V2M3 7L8 2L13 7","M3.8 10L8 5.8L12.2 10","parameter-hints-previous"),
    ("down","M8 2V14M3 9L8 14L13 9","M3.8 6L8 10.2L12.2 6","view-pane-container-expanded tree-item-expanded folding-expanded folding-manual-expanded find-expanded drop-down-button parameter-hints-next"),
]:
    draw("arrow-"+direction,arrow)
    draw(f"chevron-{direction} chevron-{direction}-compact "+aliases,chevron, width=1.4)
draw("add plus add-compact", "M2 8H14M8 2V14")
draw("remove dash","M2.5 8H13.5")
draw("close widget-close panel-close notifications-clear search-remove","M3.5 3.5L12.5 12.5M3.5 12.5L12.5 3.5")
draw("close-small","M4 4L12 12M4 12L12 4")
draw("ellipsis more toolbar-more",fill=dots((2.8,8),(8,8),(13.2,8),r=1.22))
draw("kebab-vertical",fill=dots((8,2.8),(8,8),(8,13.2),r=1.22))
draw("check","M1.9 8.3L6 12.2L14 3.8",width=1.55)
draw("check-all","M1 8L4.4 11.6L11 4.4M8 10.5L9.2 11.7L15 5")
draw("edit pencil","M2 10.7L10.7 2Q11.7 1 12.7 2L14 3.3Q15 4.3 14 5.3L5.3 14L1.5 14.5ZM9.7 3L13 6.3")
draw("copy",box(5.5,5.3,8.5,9,1.3)+"M3.2 10.6Q1.9 10.6 1.9 9.3V3Q1.9 1.7 3.2 1.7H9.2Q10.5 1.7 10.5 3")
draw("trash","M1.5 4H14.5M5.5 3.8V1.6H10.5V3.8M3.4 4.3L4.1 13Q4.2 14.4 5.6 14.4H10.4Q11.8 14.4 11.9 13L12.6 4.3M6.6 7V11M9.4 7V11",width=1.2)
draw("collapse-all search-collapse-results debug-collapse-all",box(1.6,5.2,9.3,9.2,1.2)+"M5 2H13Q14.3 2 14.3 3.3V11M4 9.8H8.5")
draw("expand-all search-expand-results",box(1.6,5.2,9.3,9.2,1.2)+"M5 2H13Q14.3 2 14.3 3.3V11M4 9.8H8.5M6.25 7.6V12")
draw("list-selection","M7 3H14M7 8H14M7 13H14M1 7.8L2.6 9.4L5 6.6")
draw("list-unordered","M6 3H14M6 8H14M6 13H14",dots((2.3,3),(2.3,8),(2.3,13),r=.95))
draw("filter testing-filter","M1.4 2.5H14.6L9.5 8.5V12L6.5 13.8V8.5Z")
draw("history timeline-view-icon","M1.6 2.4V6H5.2M1.8 5.7A6.4 6.4 0 1 1 2.2 10.7M8 4.5V8L10.5 9.6")
draw("discard settings-discard","M5.4 2.6L1.7 6.3L5.4 10M2 6.3H10.3C15.6 6.3 15.6 13.4 10.3 13.4H8")
draw("redo","M10.6 2.6L14.3 6.3L10.6 10M14 6.3H5.7C.4 6.3 .4 13.4 5.7 13.4H8")
draw("refresh refresh-compact search-refresh testing-refresh-tests","M14 1.9V6H10M13.8 5.7A6.2 6.2 0 1 0 13.8 10.2")
draw("sync sync-compact","M1.8 6A6.5 6.5 0 0 1 13.8 5.2M14 2V5.8H10.2M14.2 10A6.5 6.5 0 0 1 2.2 10.8M2 14V10.2H5.8")
draw("go-to-file","M4 6V2H10L14 6V14H4V12M1 9H9M6 6L9 9L6 12")
draw("link-external","M7.5 2H2V14H14V8.5M9.8 1.8H14.2V6.2M14 2L7 9")

# Git. Branch terminals carry a distinct change mark at the bottom right.
stem = dots((3,3),(3,13),(12,3),r=1.65)+"M3 4.7V11.3M12 4.7C12 9 4.8 6.5 3 10.8"
draw("git-branch-changes",stem,circle(11.9,12,2.1))
draw("git-branch-staged-changes",stem+"M9 12L11 14L14.6 9.8")
draw("git-branch-conflicts",stem+"M11.9 9.5V11.8",circle(11.9,14.2,.9))
draw("git-branch-create",stem+"M9.2 12H14.6M11.9 9.3V14.7")
draw("git-branch-delete",stem+"M10 10L14 14M10 14L14 10")
draw("git-commit",circle(8,8,3.55)+"M1.3 8H4.4M11.6 8H14.7")
draw("git-merge",dots((3.5,3),(3.5,13),(12.7,11.8),r=1.65)+"M3.5 4.7V11.3M3.5 5.2C3.5 10 10 7.3 12 10.2")
draw("git-compare compare-changes",dots((3.1,12.7),(12.9,3.3),r=1.65)+"M3.1 11V5Q3.1 3.5 4.6 3.5H8M5.8 1.3L8 3.5L5.8 5.7M12.9 5V11Q12.9 12.5 11.4 12.5H8M10.2 10.3L8 12.5L10.2 14.7",width=1.2)
draw("git-pull-request",dots((3,3),(3,13),(13,13),r=1.65)+"M3 4.7V11.3M13 11.3V5Q13 3 11 3H8M10 1L8 3L10 5")
draw("repo","M13.5 14.4H4.5A2 2 0 0 1 2.5 12.4V3.6Q2.5 1.6 4.5 1.6H13.5V10.4H4.5Q2.5 10.4 2.5 12.4M12 11V14M6 2V7L7.8 5.8L9.5 7V2")
draw("git-fetch cloud-download","M4 11.6A3.5 3.5 0 0 1 3.9 4.7A4.3 4.3 0 0 1 12 6A2.9 2.9 0 0 1 12 11.6M8 7V14.5M5.6 12.1L8 14.5L10.4 12.1")
draw("cloud-upload","M4 11.6A3.5 3.5 0 0 1 3.9 4.7A4.3 4.3 0 0 1 12 6A2.9 2.9 0 0 1 12 11.6M8 7V14.5M5.6 9.4L8 7L10.4 9.4")
draw("diff","M2 4.5H9M5.5 1V8M7 12H14")
draw("diff-added",frame+"M5 8H11M8 5V11")
draw("diff-removed",frame+"M5 8H11")
draw("diff-modified",frame,circle(8,8,2))

# Run, debug and tests.
play = "M3.8 2.8Q3.8 1.5 5 2.2L13.5 7.3Q14.6 8 13.5 8.7L5 13.8Q3.8 14.5 3.8 13.2Z"
draw("play run run-compact debug-run debug-start testing-run-icon notebook-execute",play,width=1.42)
draw("play-circle",circle(8,8,6.6),"M6.5 4.7L11.5 8L6.5 11.3Z")
draw("run-all testing-run-all-icon","M1.5 2.7L9 8L1.5 13.3ZM8 2.7L15 8L8 13.3")
bug = ("M4 6.3Q4 4.2 6 4.2H10Q12 4.2 12 6.3V10.5A4 4 0 0 1 4 10.5Z"
       "M6.4 4L5 1.6M9.6 4L11 1.6M4 7.5H12M8 7.6V14M4 6L1.6 4.8"
       "M4 9H1M4.3 12L1.8 13.4M12 6L14.4 4.8M12 9H15M11.7 12L14.2 13.4")
draw("debug-alt debug-alt-small testing-debug-icon",bug,width=1.2)
draw("debug run-view-icon","M2 14V2L9.5 6.5M2 14L5 12.2M8 10Q8 8.5 9.5 8.5H12Q13.5 8.5 13.5 10V11.8A2.75 2.75 0 0 1 8 11.8ZM8 10.6H13.5M9.7 8.4L9 7M11.8 8.4L12.5 7M8 11H6.5M13.5 11H15M8.4 13L7 14M13.1 13L14.5 14",width=1.2)
draw("debug-continue debug-continue-small","M2 2.7L10.6 8L2 13.3ZM13.6 2.5V13.5",width=1.5)
draw("debug-reverse-continue","M14 2.7L5.4 8L14 13.3ZM2.4 2.5V13.5",width=1.5)
draw("debug-stop",fill=box(2.9,2.9,10.2,10.2,2))
draw("debug-pause",fill=box(3.5,2.4,3,11.2,.7)+box(9.5,2.4,3,11.2,.7))
draw("debug-restart debug-rerun testing-rerun-icon","M2 1.8V6H6M2.2 5.8A6.2 6.2 0 1 1 2.4 10.8",width=1.55)
draw("debug-disconnect debug-disconnect-compact","M4 6L10 12M5 7L3 9Q1.5 10.5 3.5 12.5Q5.5 14.5 7 13L9 11M4 12L1.5 14.5M7 8L9 6M8 10L11 7M10 4L12.5 1.5M12 6L14.5 3.5")
draw("debug-step-over","M1.6 8C1.6 1 13.7 1 13.7 8M10.7 5.4L13.7 8.4L15 4.5",circle(8,12,1.8),1.45)
draw("debug-step-back","M14.4 8C14.4 1 2.3 1 2.3 8M5.3 5.4L2.3 8.4L1 4.5",circle(8,12,1.8),1.45)
draw("debug-step-into","M8 1.6V9M4.4 5.4L8 9L11.6 5.4",circle(8,13,1.7),1.5)
draw("debug-step-out","M8 9V1.6M4.4 5.2L8 1.6L11.6 5.2",circle(8,13,1.7),1.5)
draw("debug-console debug-console-view-icon",frame+"M4.2 5.3L6.9 8L4.2 10.7M9 10.7H11.5",circle(11,5.6,1))
draw("debug-gripper",fill=dots(*[(x,y) for x in (6,10) for y in (3,8,13)]))
target = "M2 5.4H7V2L14.5 8L7 14V10.6H2Z"
draw("debug-stackframe-active",fill=target)
draw("debug-stackframe debug-stackframe-focused",target)
draw("debug-stackframe-dot",fill=circle(8,8,2.2))
draw("debug-hint",circle(8,8,5.1),width=1.2)
draw("debug-breakpoint breakpoints-view-icon",fill=circle(8,8,5.6))
draw("debug-breakpoint-disabled",circle(8,8,5),width=1.55)
draw("debug-breakpoint-unverified","M4.5 4.5A5 5 0 0 1 11.5 4.5M13 8A5 5 0 0 1 8 13M5.5 12.3A5 5 0 0 1 3.1 7",width=1.55)
draw("debug-breakpoint-pending",circle(8,8,5.5)+"M8 4.7V8L10.4 9.5")
draw("debug-breakpoint-unsupported",circle(8,8,5.3)+"M4.4 11.6L11.6 4.4")
for name, outline, detail in [
    ("conditional", circle(8,8,5.45),"M5 8H11M8 5V11"),
    ("log", "M8 1.6L14.4 8L8 14.4L1.6 8Z", "M5.8 8H10.2"),
    ("function", box(2.8,2.8,10.4,10.4,2),"M6 7H10M7 11L8 5H10"),
    ("data", "M8 1.6L13.6 4.8V11.2L8 14.4L2.4 11.2V4.8Z","M6.2 6.2L9.8 9.8M6.2 9.8L9.8 6.2"),
]:
    key = "debug-breakpoint-"+name
    draw(key, outline+detail,width=1.65)
    draw(key+"-disabled",outline+detail,width=1.05)
    draw(key+"-unverified",outline+"M4 12L12 4",width=1.2)

# Diagnostics and status.
ring = circle(8,8,6.5)
draw("error error-compact dialog-error testing-failed-icon",ring+"M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5")
draw("warning warning-compact dialog-warning","M7 2.6Q8 .9 9 2.6L14.7 12.8Q15.3 14.1 13.8 14.1H2.2Q.7 14.1 1.3 12.8ZM8 6V9.1",circle(8,11.7,.82))
draw("info dialog-info",ring+"M7 7.1H8.3V11.5M6.8 11.5H9.8",circle(8,4.6,.88))
draw("pass testing-passed-icon",ring+"M4.8 8L7 10.2L11.4 5.8")
draw("circle-slash testing-skipped-icon",ring+"M3.5 12.5L12.5 3.5")
draw("circle-outline testing-unset-icon",circle(8,8,5.7))
draw("lightbulb","M6 11.5H10C10 9 12.8 9 12.8 6A4.8 4.8 0 0 0 3.2 6C3.2 9 6 9 6 11.5ZM6.5 14H9.5")
draw("bell","M2 12L3.5 9.6V6.8A4.5 4.5 0 0 1 12.5 6.8V9.6L14 12ZM8 1V2M6.6 14Q8 15.4 9.4 14")
draw("bell-dot","M8 2.3Q3.5 2.3 3.5 7V9.6L2 12H14L12.5 9.6V7.8M6.6 14Q8 15.4 9.4 14",circle(12.4,3.5,2.5))
draw("comment chat-view-icon","M2 2H14Q15 2 15 3V10Q15 11 14 11H8L4 14.4V11H2Q1 11 1 10V3Q1 2 2 2ZM4.5 5.4H11.5M4.5 8H9")
draw("pin","M8 1.5L14.5 8M9 2.5L5 6.5H2L9.5 14V11L13.5 7M5.5 10.5L1.5 14.5")


def build():
    font = FontBuilder(EM, isTTF=True)
    font.setupGlyphOrder(list(glyphs))
    font.setupCharacterMap(cmap)
    font.setupGlyf(glyphs)
    font.setupHorizontalMetrics({n:(EM, getattr(g, "xMin", 0)) for n,g in glyphs.items()})
    font.setupHorizontalHeader(ascent=ASCENT, descent=ASCENT-EM)
    font.setupNameTable({"familyName":"JetCode Icons", "styleName":"Regular",
                         "psName":"JetCodeIcons-Regular", "fullName":"JetCode Icons Regular"})
    font.setupOS2(sTypoAscender=ASCENT, sTypoDescender=ASCENT-EM,
                  usWinAscent=ASCENT, usWinDescent=EM-ASCENT)
    font.setupPost()
    font.setupMaxp()
    font.font.recalcTimestamp = False
    font.font["head"].created = font.font["head"].modified = 3850070400
    font.font.flavor = "woff"
    out = io.BytesIO()
    font.save(out)
    theme = {"fonts":[{"id":FONT, "src":[{"path":"./icons.woff","format":"woff"}],
                       "weight":"normal", "style":"normal"}], "iconDefinitions": definitions}
    return {"icons.woff":out.getvalue(), "icons.json":(json.dumps(theme,indent=2)+"\n").encode()}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for filename, data in build().items():
        target = ROOT / filename
        if args.check:
            if target.read_bytes() != data:
                raise SystemExit(f"Regenerate {filename}")
        else:
            target.write_bytes(data)
    print(f"{len(cmap)} glyphs, {len(definitions)} product icons")
