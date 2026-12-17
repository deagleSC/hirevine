

def test_remove_node_needs_a_removal_request():
    from app.graphs.builder_agent import unrequested_removal

    rm = [{"op": "remove_node", "node": "take_home"}]
    assert unrequested_removal(rm, "Add Go as a nice-to-have criterion, weight 2.")
    assert unrequested_removal(rm, "The OA should have 30 questions.")
    for ok in ("Drop the take-home", "Skip the AI interview.", "We don't need an online assessment for this role.",
               "Remove the take-home and the OA.", "Run it without the take-home"):
        assert not unrequested_removal(rm, ok)
    assert not unrequested_removal([{"op": "update_node"}], "30 questions")
