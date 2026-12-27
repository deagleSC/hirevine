

def test_remove_node_needs_a_removal_request():
    from app.graphs.builder_agent import unrequested_removal

    rm = [{"op": "remove_node", "node": "take_home"}]
    assert unrequested_removal(rm, "Add Go as a nice-to-have criterion, weight 2.")
    assert unrequested_removal(rm, "The OA should have 30 questions.")
    for ok in ("Drop the take-home", "Skip the AI interview.", "We don't need an online assessment for this role.",
               "Remove the take-home and the OA.", "Run it without the take-home"):
        assert not unrequested_removal(rm, ok)
    assert not unrequested_removal([{"op": "update_node"}], "30 questions")


def test_keep_only_asks_to_remove_the_other_steps():
    from app.graphs.builder_agent import unrequested_removal

    take_home, interview = {"op": "remove_node", "node": "take_home"}, {"op": "remove_node", "node": "ai_interview"}
    for ok in ("only keep the interview node", "Keep only the interview", "I just want the interview",
               "Just the interview stage please", "nothing but the interview"):
        assert not unrequested_removal([take_home], ok), ok
        assert unrequested_removal([interview], ok), ok  # the step they asked to keep
    assert unrequested_removal([take_home], "I only want 30 questions in the OA")
    assert unrequested_removal([take_home], "Only 30 questions in the OA")


JD = ("Senior Backend Engineer in Bengaluru. We're hiring someone to build payments services in Python (FastAPI) and "
      "PostgreSQL on AWS and mentor two engineers. Native English speaker. Nice to have: Kafka.")


def test_our_own_instructions_are_not_criteria():
    from app.graphs.builder_agent import is_our_rule

    # As drafted by the production model on 23 December 2026.
    for copied in ("Use only JD info", "No invented salary/perks/location", "Plain neutral English, addressed to you",
                   "No prohibited attributes", "Hiring pipeline"):
        assert is_our_rule(copied, JD), copied
    for real in ("Python (FastAPI)", "PostgreSQL schema design", "AWS", "Kafka integration", "Mentoring engineers",
                 "Payments / ledger domain knowledge", "Backend service architecture", "DevOps practices",
                 "Problem-solving and communication", "Native English speaker"):
        assert not is_our_rule(real, JD), real


def _draft(*criteria: str) -> dict:
    return {"title": "Senior Backend Engineer", "summary": "Build payments services.",
            "criteria": [{"name": c, "must_have": True} for c in criteria], "take_home_brief": "Build a small ledger.",
            "take_home_rubric": [{"name": "Correctness"}], "interview_focus_areas": ["Python", "PostgreSQL"]}


async def test_a_draft_that_copied_the_instructions_is_drafted_again():
    from hirevine_ai.fake import FakeChatModel

    from app.graphs.builder_agent import draft_listing
    from app.graphs.schemas import ListingDraft

    FakeChatModel.script(ListingDraft, _draft("Use only JD info", "Hiring pipeline"), _draft("Python", "Kafka"))
    out = await draft_listing({"message": JD})
    assert [c["name"] for c in out["draft"]["criteria"]] == ["Python", "Kafka"]


async def test_instructions_copied_twice_never_reach_the_listing():
    from hirevine_ai.fake import FakeChatModel

    from app.graphs.builder_agent import draft_listing
    from app.graphs.schemas import ListingDraft

    FakeChatModel.script(ListingDraft, _draft("Use only JD info"), _draft("Use only JD info"))
    out = await draft_listing({"message": JD})
    assert [(c["name"], c["must_have"]) for c in out["draft"]["criteria"]] == [("Python", False), ("PostgreSQL", False)]


def test_lookalike_spaces_and_hyphens_in_a_draft_become_ordinary_ones() -> None:
    from app.graphs.schemas import ListingDraft

    draft = ListingDraft.model_validate({
        "title": "Product\u00a0Designer", "summary": "Owns end\u2011to\u2011end design.",
        "criteria": [{"name": "Problem\u2011solving"}], "interview_focus_areas": ["Design\u00a0systems"],
        "take_home_brief": "3\u202fhours", "take_home_rubric": [{"name": "Mock\u2011up"}]})
    assert draft.title == "Product Designer"
    assert draft.criteria[0].name == "Problem-solving"
    assert draft.take_home_rubric[0].name == "Mock-up"
    assert not {"\u00a0", "\u202f", "\u2011"} & set(draft.model_dump_json())
