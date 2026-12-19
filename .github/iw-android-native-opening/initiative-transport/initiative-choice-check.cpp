#include "initiative-choice.h"
#include "quest-choice.h"
#include <cassert>
#include <string>

int main() {
    using namespace initiative_choice;
    const auto exact=R"({"event":"npc-initiative","options":["quiet","ask-promise"]})";
    assert(canonical(exact));
    assert(!canonical(std::string(exact)+"\n"));
    assert(!canonical(std::string(exact)+std::string("\0",1)));
    assert(!canonical(R"({"options":["quiet","ask-promise"],"event":"npc-initiative"})"));
    assert(!canonical(R"({"event":"npc-initiative","options":["quiet","ask-promise"],"promise":"private"})"));
    assert(!canonical(quest_choice::packet));
    assert(!quest_choice::canonical(packet));
    assert(wire("A")=="quiet");
    assert(wire("B")=="ask-promise");
    for(std::string_view bad:{"","C","a","B\n","quiet","ask-promise","explore","AB"})assert(wire(bad).empty());
}
