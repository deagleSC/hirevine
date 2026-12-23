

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
