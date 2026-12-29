"""Render the two study figures and the README evidence from saved numbers."""

import json
from pathlib import Path
from shutil import copyfile
from xml.etree import ElementTree as ET

from report import RESULT, ROOT


def read(name):
    return json.loads((RESULT / name).read_text())


def element(parent, tag, **attributes):
    return ET.SubElement(
        parent, tag, {k.replace("_", "-"): str(v) for k, v in attributes.items()}
    )


def label(parent, x, y, value, **style):
    element(parent, "text", x=x, y=y, **style).text = str(value)


def figure(title, description, width, height):
    svg = ET.Element(
        "svg",
        xmlns="http://www.w3.org/2000/svg",
        width=str(width),
        height=str(height),
        viewBox=f"0 0 {width} {height}",
        role="img",
    )
    element(svg, "title").text = title
    element(svg, "desc").text = description
    element(svg, "rect", width=width, height=height, fill="#faf8f2")
    layer = element(svg, "g", fill="#243739", font_family="sans-serif")
    label(layer, 24, 36, title, font_size=21)
    return svg, layer


def write_svg(name, svg):
    ET.indent(svg)
    (ROOT / "figures" / name).write_bytes(ET.tostring(svg, encoding="utf-8") + b"\n")


def comparison(rows):
    rows = sorted(rows, key=lambda r: -r["mean_accuracy"])
    svg, g = figure(
        "How the fold assignments change the count",
        "Lines show the range of correct training predictions. Dots show the mean.",
        760,
        510,
    )
    label(
        g,
        24,
        65,
        "Correct samples in each repeat. Line: range. Dot: mean.",
        font_size=14,
    )
    low = min(min(r["repeat_correct"]) for r in rows) // 5 * 5
    high = (max(max(r["repeat_correct"]) for r in rows) + 4) // 5 * 5

    def position(n):
        return 250 + (n - low) * 465 / (high - low)

    for n in range(low, high + 1, 5):
        x = position(n)
        element(g, "line", x1=x, x2=x, y1=86, y2=465, stroke="#d6d6cb")
        label(g, x, 488, n, text_anchor="middle", font_size=13)
    for i, r in enumerate(rows):
        n = r["repeat_correct"]
        y = 102 + i * 27
        label(g, 24, y + 5, r["model"], font_size=14)
        element(
            g,
            "line",
            x1=position(min(n)),
            x2=position(max(n)),
            y1=y,
            y2=y,
            stroke="#487a79",
            stroke_width=3,
        )
        element(g, "circle", cx=position(sum(n) / len(n)), cy=y, r=4, fill="#223e42")
    write_svg("comparison.svg", svg)


def calibration():
    model = read("fixed-rule.json")["model"]
    bins = read("calibration.json")[model]["bins"]
    svg, g = figure(
        "Do the probabilities match the sample labels?",
        "Points compare observed fractions with mean predicted probabilities in training bins.",
        550,
        440,
    )
    x = lambda p: 80 + 400 * p
    y = lambda p: 350 - 275 * p
    for t in [0, 0.25, 0.5, 0.75, 1]:
        element(g, "line", x1=x(0), x2=x(1), y1=y(t), y2=y(t), stroke="#dfdfd6")
        label(g, x(t), 374, t, text_anchor="middle")
        label(g, 65, y(t) + 5, t, text_anchor="end")
    element(
        g,
        "line",
        x1=x(0),
        x2=x(1),
        y1=y(0),
        y2=y(1),
        stroke="#736d60",
        stroke_dasharray="5 5",
    )
    for b in bins:
        dot = element(
            g,
            "circle",
            cx=x(b["mean_probability"]),
            cy=y(b["malignant_fraction"]),
            r=5,
            fill="#366f70",
        )
        element(dot, "title").text = f"{b['n']} samples"
    label(g, 82, 62, "Observed fraction malignant", font_size=14)
    label(
        g,
        280,
        412,
        f"Mean predicted probability · {model}",
        text_anchor="middle",
        font_size=15,
    )
    write_svg("calibration.svg", svg)


def evidence(rows):
    s = read("summary.json")
    f = read("fixed-rule.json")
    c = f["test"]
    lo, hi = f["recall_ci95"]
    earlier = max(r["earlier"]["cv_accuracy"] for r in rows)
    tie = [r for r in rows if r["earlier"]["cv_accuracy"] == earlier]
    held_out = read("test-agreement.json")
    low_bin = read("calibration.json")[f["model"]]["bins"][0]
    text = f"""In the saved comparison, {len(tie)} models tied at {earlier:.2%} accuracy: the RBF support vector machine, logistic regression on principal components and hard voting. The RBF support vector machine came first because recall broke the tie. Recall is the share of malignant samples classified as malignant. Repeating the split changes the order. I cannot name a single best model from these results.

| Model | Earlier CV accuracy | Mean accuracy across repeats | Correct samples per repeat (range) | Difference from RBF on the same repeat (range) | Earlier test recall |
| --- | ---: | ---: | ---: | ---: | ---: |
"""
    for r in sorted(rows, key=lambda r: -r["mean_accuracy"]):
        n = r["repeat_correct"]
        d = r["paired_correct_minus_rbf"]
        text += (
            f"| {r['model']} | {r['earlier']['cv_accuracy']:.2%} | {r['mean_accuracy']:.2%} | "
            f"{min(n)} to {max(n)} | {min(d):+d} to {max(d):+d} | {r['earlier']['test_recall']:.1%} |\n"
        )
    text += f"""
The ranges describe {s["repeats"]} assignments of the same {s["training"]} training samples to {s["folds"]} folds. They show how sensitive the count is to the split. Each repeat reuses the same samples. [Model results](results/models.json) · [Saved comparison](data/earlier-comparison.json)

### Two kinds of mistakes

At the fixed training threshold of {f["threshold"]:.2f}, the model classified {c["tp"]} of {s["test_malignant"]} held-out malignant samples as malignant. The count of malignant samples that were missed was {c["fn"]}. In these records, that means the recorded class is malignant and the model predicted benign. For {c["fp"]} samples the recorded class was benign and the model predicted malignant. Recall was {c["recall"]:.1%} (95% Wilson interval {lo:.1%} to {hi:.1%}). Among {s["test"]} test samples, changing the classification of one malignant sample moves recall by {s["test_recall_step"] * 100:.1f} percentage points. This interval describes sampling uncertainty for a fixed model. It cannot measure how results would change in a different setting. [Fixed rule](results/fixed-rule.json) · [Predefined protocol](PROTOCOL.md)

I use out-of-fold probabilities for the threshold and cost exercises. For each training sample, I average scores from fits that excluded that sample. The calibration figure groups those scores into bins and compares predicted probabilities with observed fractions. In the lowest bin, {low_bin["n"]} samples had an average predicted probability of {low_bin["mean_probability"]:.1%}, and {low_bin["malignant_fraction"]:.1%} were malignant. Bins with few samples give imprecise fractions. [Bin counts and means](results/calibration.json)

![RBF probability calibration across training samples](figures/calibration.svg)

### Measurements and agreement

The first three principal components explain {s["first_three_variance"]:.1%} of the variation after standardization. My earlier summary confused features with components. It takes {s["components_95"]} components to reach 95%. Each is a weighted combination of the {s["features"]} original measurements. K-Means uses all {s["samples"]} standardized rows for a description. Its adjusted Rand index is {s["kmeans_ari"]:.3f}, a measure of agreement with the recorded classes after accounting for chance. [Components](results/components.json) · [Summary](results/summary.json)

At their ordinary decision rules, all models classified {held_out["all_correct"]} of the {s["test"]} held-out samples correctly. A majority differed from the recorded class on {held_out["majority_wrong"]}. [Held-out agreement](results/test-agreement.json)

In the separate descriptive folds, all fourteen models agreed on {s["unanimous"]} samples. They all classified {s["all_correct"]} correctly. A majority classified {s["majority_wrong"]} incorrectly. Agreement can include a shared mistake. [Sample votes](results/film.json)
"""
    return text


def publish():
    rows = read("models.json")
    comparison(rows)
    calibration()
    path = ROOT / "README.md"
    before, rest = path.read_text().split("<!-- results begin -->")
    _, after = rest.split("<!-- results end -->")
    path.write_text(
        before
        + "<!-- results begin -->\n\n"
        + evidence(rows)
        + "\n<!-- results end -->"
        + after
    )
    dest = ROOT / "site/src/data"
    dest.mkdir(parents=True, exist_ok=True)
    for path in RESULT.glob("*.json"):
        copyfile(path, dest / path.name)
