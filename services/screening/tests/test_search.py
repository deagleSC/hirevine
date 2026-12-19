from app.domain.search import substantive


def test_name_and_contact_lines_are_not_worth_asking_about():
    assert not substantive("[NAME]")
    assert not substantive("[EMAIL] | [PHONE] | Bengaluru")
    assert substantive("Owned the PostgreSQL schema and data modelling for the ledger")
