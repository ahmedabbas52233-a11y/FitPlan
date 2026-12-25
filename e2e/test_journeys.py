import re

import pytest
from axe_playwright_python.sync_playwright import Axe
from playwright.sync_api import Locator, Page, expect

PAGES = [
    "/", "/welcome", "/today", "/plan", "/library", "/movements", "/movements/squat", "/coach", "/breathe", "/example",
    "/fourth-dimension", "/diary", "/progress", "/account", "/login", "/register", "/forgot", "/confirm", "/privacy", "/nothing-here",
]


def set_up_week(page: Page) -> None:
    page.goto("/welcome")
    page.get_by_role("button", name="Choose movements").click()
    for name in ("Walk", "Squats", "Side stretch"):
        page.get_by_role("checkbox", name=name).check()
    page.get_by_role("button", name="Build my week").click()
    expect(page.get_by_role("heading", name="Your week is tied")).to_be_visible()


def drag(page: Page, card: Locator, lane: Locator) -> None:
    """Move in small steps, as a hand does, so the board notices each lane on the way."""
    card.scroll_into_view_if_needed()
    start, end = card.bounding_box(), lane.bounding_box()
    page.mouse.move(start["x"] + 10, start["y"] + 8)
    page.mouse.down()
    page.mouse.move(start["x"] + 30, start["y"] + 12, steps=4)
    page.mouse.move(end["x"] + end["width"] / 2, start["y"] + 20, steps=12)
    page.mouse.up()


@pytest.mark.parametrize("path", PAGES)
def test_every_page_opens(page: Page, path: str):
    refused: list[str] = []
    page.on("console", lambda m: refused.append(m.text) if "Content Security Policy" in m.text else None)
    page.goto(path)
    expect(page.locator("h1").first).to_be_visible()
    assert refused == []


@pytest.mark.parametrize("path", PAGES)
def test_no_page_scrolls_sideways_on_a_phone(page: Page, path: str):
    page.set_viewport_size({"width": 360, "height": 760})
    page.goto(path)
    expect(page.locator("h1").first).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth") <= 360


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_pages_are_accessible(page: Page, theme: str):
    """Scan the pages that hold data, and a dialog, with axe."""
    page.emulate_media(color_scheme=theme, reduced_motion="reduce")
    set_up_week(page)
    problems = {}
    for path in ("/", "/today", "/plan", "/library", "/movements", "/coach", "/example", "/diary", "/progress", "/account"):
        page.goto(path)
        expect(page.locator("h1").first).to_be_visible()
        if found := Axe().run(page).response["violations"]:
            problems[path] = [(v["id"], v["nodes"][0]["html"]) for v in found]
    page.goto("/library")
    page.get_by_role("button", name="Build an activity").click()
    if found := Axe().run(page).response["violations"]:
        problems["dialog"] = [(v["id"], v["nodes"][0]["html"]) for v in found]
    assert problems == {}


def test_from_setup_to_the_diary(page: Page):
    set_up_week(page)
    page.goto("/coach")
    page.get_by_label("Say how you feel").fill("15 minutes, stiff from my desk")
    page.get_by_role("button", name="Find a session").click()
    page.get_by_role("button", name="Start Side stretch").click()

    page.get_by_role("button", name="Start", exact=True).click()
    page.get_by_role("button", name="Finish").click()
    page.get_by_role("radio", name="Steady").check()
    page.get_by_label("Diary note").fill("Looser already")
    page.get_by_role("button", name="Save session").click()
    expect(page.get_by_text("minutes this week")).to_be_visible()

    page.goto("/diary")
    expect(page.get_by_text("Looser already")).to_be_visible()
    expect(page.get_by_text("felt steady")).to_be_visible()


def test_signing_up_keeps_the_guest_plan(page: Page):
    set_up_week(page)
    page.goto("/register")
    page.get_by_label("Name").fill("Sana")
    page.get_by_label("Email").fill("sana@example.com")
    page.get_by_label("Password").fill("purple tractor lamp")
    page.get_by_role("button", name="Create account").click()
    page.wait_for_url("**/today")
    page.goto("/library")
    expect(page.get_by_role("heading", name="3 activities")).to_be_visible()

    page.goto("/account")
    page.get_by_label("Send it at").select_option("8")
    expect(page.get_by_text("Waiting for you to confirm")).to_be_visible()
    page.get_by_role("button", name="Sign out").click()
    expect(page.get_by_role("link", name="Sign in")).to_be_visible()


def test_the_example_can_be_played_with_and_saves_nothing(page: Page):
    writes: list[str] = []
    page.on("request", lambda r: writes.append(r.url) if r.method != "GET" else None)
    page.goto("/example")
    expect(page.get_by_role("heading", level=1)).to_have_text("Nearly there")

    page.get_by_role("button", name="Mark Lunges as done").click()
    page.get_by_role("button", name="Mark Toe reach as done").click()
    expect(page.get_by_role("heading", level=1)).to_have_text("Goal reached")

    lanes = page.locator(".lane")
    drag(page, page.get_by_text("Easy run"), lanes.nth(6))  # a finished session can't move to a later day
    expect(page.get_by_text("can't move to a later day")).to_be_visible()
    drag(page, page.get_by_text("Long walk"), lanes.nth(0))
    expect(lanes.nth(0)).to_contain_text("Long walk")
    assert writes == []


def test_the_plan_opens_offline(page: Page):
    set_up_week(page)
    page.evaluate("navigator.serviceWorker.ready.then(() => null)")
    # Follow the link: a week set up on a weekend starts on the next Monday.
    page.get_by_role("link", name="See my week").click()
    expect(page.locator(".card").first).to_be_visible()
    page.reload()
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    page.reload()
    expect(page.locator(".card").first).to_be_visible()
    cards = page.locator(".card").count()

    page.context.set_offline(True)
    page.reload()
    expect(page.locator(".card")).to_have_count(cards)
    expect(page.get_by_text(re.compile("You're offline"))).to_be_visible()
