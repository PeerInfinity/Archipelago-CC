"""
Rule types a game defines itself with the Rule Builder: their body is exported, or the rule stays closed
(exporter/analyzer/custom_rules.py). The page's side is frontend/modules/stateManager/customRuleBodies.test.js.
"""

import dataclasses

import pytest

from exporter.analyzer.custom_rules import Unreadable, check_body, fixed_answer
from exporter.foreign_rule_builder import serialize_foreign_resolved_rule
from exporter.games.base import helper_discovery
from rule_builder.rules import And, Has, Rule
from test_json.exporter import custom_rule_shapes as shapes


def definitions(h):
    return h.get_helper_definitions(h.world)


def test_the_page_fixture_is_fresh():
    assert shapes.FIXTURE.read_text(encoding='utf-8') == shapes.text(), \
        'run: python -m test_json.exporter.custom_rule_shapes --write'


@pytest.mark.parametrize('name', shapes.READABLE)
def test_a_readable_type_has_a_body(name):
    h = shapes.handler()
    node = shapes.export(shapes.make(name, shapes.READABLE[name]), h)
    assert node['rule'] in definitions(h)


@pytest.mark.parametrize('name', shapes.UNREADABLE)
def test_an_unreadable_type_is_a_rule_nothing_defines(name):
    h = shapes.handler()
    node = shapes.export(shapes.make(name, shapes.UNREADABLE[name]), h)
    assert node['rule'] == f'{name}__unresolved'
    assert node['rule'] not in definitions(h)


def test_a_name_of_the_pages_own_gets_a_number(monkeypatch):
    h = shapes.handler()
    rule = shapes.make('HasAny', {'item_names': ('A',)})
    assert shapes.export(rule, h)['rule'] == 'HasAny__2'
    assert 'HasAny' not in definitions(h)
    assert shapes.export(shapes.make('TableSum', {}), h)['rule'] == 'TableSum'
    # Without the registry (the packed exporter) every name gets one
    monkeypatch.setattr(helper_discovery, '_page_rule_names', lambda: None)
    h = shapes.handler()
    assert shapes.export(shapes.make('TableSum', {}), h)['rule'] == 'TableSum__2'
    assert 'TableSum__2' in definitions(h)


def test_the_registry_holds_the_pages_own_names():
    assert {'Has', 'And', 'Not', 'List', 'CountCheck'} <= helper_discovery._page_rule_names()


def test_child_rules_of_a_type_inside_ordinary_rules():
    h = shapes.handler()
    inner = shapes.make('ExactlyOne', {'children': 2})
    node = shapes.export(And.Resolved((Has.Resolved('A', count=1, player=1), inner), player=1), h)
    assert node['children'][0] == {'rule': 'Has', 'args': {'item_name': 'A'}}
    assert node['children'][1]['rule'] == 'ExactlyOne'
    assert [c['rule'] for c in node['children'][1]['args']['children']['args']['value']] == ['Has', 'Has']


def test_a_type_inside_a_type():
    h = shapes.handler()
    cls = shapes.CustomRuleRegister.custom_rules[shapes.GAME]['ExactlyOne']
    outer = cls.Resolved((shapes.make('TableSum', {}), Has.Resolved('A', count=1, player=1)), player=1)
    assert shapes.export(outer, h)['args']['children']['args']['value'][0] == {'rule': 'TableSum'}


def test_a_field_that_holds_rules_only_sometimes_closes_the_odd_one():
    h = shapes.handler()
    cls = shapes.CustomRuleRegister.custom_rules[shapes.GAME]['RulesInField']
    assert shapes.export(shapes.make('RulesInField', {'children': 2}), h)['rule'] == 'RulesInField'
    assert shapes.export(cls.Resolved((), player=1), h)['rule'] == 'RulesInField'
    assert shapes.export(cls.Resolved(('A', 'B'), player=1), h)['rule'] == 'RulesInField__unresolved'


def test_upstreams_rules_without_to_dict_reach_the_same_node():
    """On a host with upstream's Rule Builder the foreign serializer walks the tree."""
    h = shapes.handler()
    inner = shapes.make('ExactlyOne', {'children': 2})
    seen = []

    @dataclasses.dataclass(frozen=True)
    class Upstream:
        children: tuple
        player: int = 1
    Upstream.rule_name = 'And'

    def custom(rule):
        seen.append(rule)
        return h.custom_rule_node(rule)
    node = serialize_foreign_resolved_rule(Upstream((Upstream(()),)), custom)
    assert node == {'rule': 'And', 'children': [{'rule': 'And', 'children': []}]} and len(seen) == 2
    assert serialize_foreign_resolved_rule(inner, h.custom_rule_node) == h.rule_to_dict(inner)


@pytest.mark.parametrize('body', [
    None, {'type': 'error'}, {'type': 'name', 'name': 'lost'},
    {'type': 'conditional', 'test': {'type': 'name', 'name': 'n'}, 'if_true': {'type': 'constant', 'value': True},
     'if_false': None},
    {'type': 'return', 'value': None},
])
def test_a_body_that_lost_a_part_is_refused(body):
    with pytest.raises(Unreadable):
        check_body(body, ['n'])


def test_a_whole_body_is_accepted():
    check_body({'type': 'block', 'statements': [
        {'type': 'assign', 'name': 'x', 'value': {'type': 'constant', 'value': None}},
        {'type': 'for_iter', 'vars': ['a', 'b'], 'iterable': {'type': 'name', 'name': 'n'}, 'body': [
            {'type': 'name', 'name': 'a'}, {'type': 'name', 'name': 'x'}]}]}, ['n'])


# -- A rule that never looks at the state ---------------------------------------------------------

@pytest.mark.parametrize('values, expected', [({'item': 'A', 'start': 10}, 'True_'),
                                              ({'item': 'B', 'start': 10}, 'False_')])
def test_a_rule_decided_by_its_fields_gets_its_answer(values, expected):
    h = shapes.handler()
    assert shapes.export(shapes.make('FixedByFields', values), h) == {'rule': expected}


def test_a_readable_type_keeps_its_body_though_its_answer_is_fixed():
    h = shapes.handler()
    rule = shapes.make('FieldRange', {'rounds': 0})
    assert fixed_answer(rule) is False
    assert shapes.export(rule, h)['rule'] == 'FieldRange'


@pytest.mark.parametrize('name', shapes.NOT_FIXED)
def test_no_fixed_answer(name):
    h = shapes.handler()
    rule = shapes.make(name, {})
    assert fixed_answer(rule) is None
    assert shapes.export(rule, h) == {'rule': f'{name}__unresolved'}


def test_a_rule_in_a_field_is_no_fixed_data():
    assert fixed_answer(shapes.make('ChildAsValue', {'children': 1})) is None


def test_every_made_up_type_is_tested():
    listed = {*shapes.READABLE, *shapes.UNREADABLE, *shapes.NOT_FIXED, 'FixedByFields'}
    assert listed == set(shapes.CustomRuleRegister.custom_rules[shapes.GAME])
    assert all(issubclass(c, Rule) for c in shapes.CustomRuleRegister.custom_rules[shapes.GAME].values())
