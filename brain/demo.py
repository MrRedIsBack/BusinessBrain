"""Made-up people for screenshots and for `--demo`. Nobody here is real."""
import random
from datetime import date, timedelta

from .store import check_brain, empty


def build():
    def day(offset):
        return (date.today() + timedelta(days=offset)).isoformat()

    data = empty()
    data["companies"] = [
        dict(id="c_fern", name="Fernway Robotics", status="target", industry="Robotics", website="https://example.com",
             tags=["hardware"], notes="Hiring a partnerships lead this spring.", created=day(-60)),
        dict(id="c_lumo", name="Lumo Health", status="active", industry="Health tech", tags=["client"],
             notes="Pilot runs until the end of the quarter.", created=day(-120)),
        dict(id="c_patch", name="Patchwork Studio", status="active", industry="Design", tags=["design"], created=day(-90)),
        dict(id="c_north", name="Northbeam Capital", status="watching", industry="Venture", tags=["investor"], created=day(-30)),
        dict(id="c_kiln", name="Kiln Coffee", status="past", industry="Food", tags=[], created=day(-300)),
    ]
    people = [
        ("p_maya", "Maya Lindqvist", "contact", "c_lumo", "Head of Product", "Product breakfast", ["client"], 30),
        ("p_theo", "Theo Marsh", "contact", "c_patch", "Founder", "University", ["design", "close"], 30),
        ("p_ines", "Inês Carvalho", "contact", "c_fern", "Robotics Engineer", "Hackathon", ["hardware"], 60),
        ("p_sam", "Sam Okafor", "contact", None, "Freelance developer", "University", ["close"], 90),
        ("p_priya", "Priya Raman", "want", "c_fern", "CEO", "Founders group chat", ["hardware"], None),
        ("p_jonas", "Jonas Weber", "want", "c_north", "Partner", "Founders group chat", ["investor"], None),
        ("p_lena", "Lena Novak", "want", None, "Writes about solo businesses", "Newsletter", ["writer"], None),
        ("p_omar", "Omar Haddad", "want", "c_north", "Analyst", "Founders group chat", ["investor"], None),
        ("p_ruth", "Ruth Adeyemi", "contact", "c_kiln", "Owner", "Old client", [], None),
        ("p_kai", "Kai Tanaka", "want", "c_patch", "Illustrator", "Design Discord", ["design"], None),
    ]
    data["people"] = [
        dict(id=i, name=n, status=s, company_id=c, role=r, source=src, tags=t, every_days=e, created=day(-60))
        for i, n, s, c, r, src, t, e in people]
    data["people"][4]["notes"] = "Posts thoughtful things about small teams. Ask how they choose pilot customers."
    links = [("p_maya", "p_theo", "worked together"), ("p_theo", "p_sam", "flatmates"),
             ("p_ines", "p_priya", "reports to"), ("p_sam", "p_jonas", "met at a conference"),
             ("c_north", "c_fern", "invested in"), ("p_theo", "p_kai", "hires"), ("p_ruth", "p_maya", "friends")]
    data["links"] = [dict(id=f"l_{n}", a=a, b=b, label=label) for n, (a, b, label) in enumerate(links)]
    actions = [
        ("Send the pilot summary", "p_maya", -2, None), ("Ask for an intro to Priya", "p_ines", 0, None),
        ("Reply to the logo draft", "p_theo", 0, None), ("Check the partnerships job post", "c_fern", 3, None),
        ("Catch up over coffee", "p_sam", 5, None), ("Comment on their next article", "p_lena", None, None),
        ("Find something useful to share", "p_jonas", None, None), ("Update my portfolio page", None, None, None),
        ("Book the product breakfast", "p_maya", -9, -9)]
    data["actions"] = [
        dict(id=f"a_{n}", title=t, about=a, due=None if d is None else day(d),
             done=None if x is None else day(x), created=day(-12)) for n, (t, a, d, x) in enumerate(actions)]
    log = [("p_maya", -9, "met", "Walked through the pilot. They want a one-page summary for their team."),
           ("p_theo", -4, "message", "Sent over two logo directions."),
           ("p_ines", -20, "call", "Talked about their new robot arm. Happy to introduce me to Priya."),
           ("p_sam", -110, "met", "Dinner and a long chat about pricing."),
           ("p_priya", -6, "note", "Asked the group for advice on pricing pilots."),
           ("c_lumo", -15, "note", "Pilot started with two teams.")]
    data["log"] = [dict(id=f"g_{n}", about=a, date=day(d), kind=k, text=t) for n, (a, d, k, t) in enumerate(log)]
    data["notes"] = [
        dict(id="n_1", title="Pilot pricing ideas", tags=["pricing"], linked=["p_maya", "c_lumo"], pinned=True, updated=day(-1) + "T10:00:00.000Z",
             body="## What we know\nTwo teams use it every week. **Nobody has asked about price yet.**\n\n## Options\n- Flat fee for the quarter\n- Per team, with a cap\n\n"
                  "## Before the next call\n- [x] Ask Maya who signs off\n- [ ] Draft a one-page summary\n- [ ] Pick one option to lead with\n\n> Keep it simple enough to explain in one sentence."),
        dict(id="n_2", title="Questions for Priya", tags=["intro"], linked=["p_priya"], updated=day(-3) + "T10:00:00.000Z",
             body="- How did they choose their first pilot customers?\n- What would they do differently?"),
        dict(id="n_3", title="Book list", tags=["learning"], updated=day(-12) + "T10:00:00.000Z",
             body="- [ ] Something on negotiation\n- [x] The one Theo lent me"),
    ]
    add_money(data)
    return check_brain(data)


def add_money(data):
    """Fourteen months of invented finances, the same every time."""
    rng = random.Random(7)
    today = date.today()
    months = []
    year, month = today.year, today.month
    for _ in range(14):
        months.insert(0, date(year, month, 1))
        year, month = (year - 1, 12) if month == 1 else (year, month - 1)

    accounts = [("acc_main", "Everyday account", "bank", 900), ("acc_save", "Rainy day savings", "savings", 2400),
                ("acc_inv", "Index fund", "investment", 1800), ("acc_card", "Credit card", "debt", -650)]
    data["accounts"] = [dict(id=i, name=n, kind=k) for i, n, k, _ in accounts]
    level = {i: start for i, _, _, start in accounts}

    recurring = [("Rent", "bill", 640, "month", 1, "Home"), ("Phone plan", "bill", 12, "month", 14, "Home"),
                 ("Music streaming", "subscription", 11.99, "month", 20, "Fun"),
                 ("Cloud storage", "subscription", 2.49, "month", 8, "Work"),
                 ("Domain name", "subscription", 14, "year", 22, "Work"),
                 ("Design retainer", "income", 850, "month", 28, "Freelance")]
    for n, (name, kind, amount, every, dom, category) in enumerate(recurring):
        due = today.replace(day=dom)
        if due <= today:
            due = (due.replace(day=1) + timedelta(days=32)).replace(day=dom)
        data["recurring"].append(dict(id=f"r_{n}", name=name, kind=kind, amount=amount, every=every,
                                      next=due.isoformat(), day=dom, category=category))

    def spend(name, category, amount, when, kind="expense"):
        if when <= today:
            data["transactions"].append(dict(id=f"t_{len(data['transactions'])}", name=name, type=kind,
                                             category=category, amount=round(amount, 2), date=when.isoformat()))

    for first in months:
        for name, kind, amount, every, dom, category in recurring:
            if every == "month":
                spend(name, category, amount, first.replace(day=dom), "income" if kind == "income" else "expense")
        for name, category, low, high, times in [
                ("Groceries", "Food", 22, 48, 5), ("Lunch out", "Food", 7, 15, 4), ("Train", "Travel", 6, 38, 3),
                ("Books", "Learning", 8, 24, 1), ("Something for the flat", "Home", 10, 60, 1),
                ("Evening out", "Fun", 12, 45, 2)]:
            for _ in range(times):
                spend(name, category, rng.uniform(low, high), first.replace(day=rng.randint(1, 28)))
        spend("Freelance project", "Freelance", rng.uniform(450, 1250), first.replace(day=2), "income")
        level["acc_main"] += rng.uniform(-180, 220)
        level["acc_save"] += rng.uniform(60, 260)
        level["acc_inv"] *= 1 + rng.uniform(-0.035, 0.07)
        level["acc_inv"] += 75
        level["acc_card"] = min(0, level["acc_card"] + rng.uniform(-60, 110))
        for account, amount in level.items():
            data["balances"].append(dict(id=f"b_{len(data['balances'])}", account_id=account,
                                         date=first.isoformat(), amount=round(amount, 2)))
