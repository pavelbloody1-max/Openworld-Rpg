#include "quest-choice.h"
#include <cassert>
#include <iostream>
int main() {
 using namespace quest_choice;
 assert(canonical("{\"task\":\"choose-quest-clue\",\"options\":[\"inspect\",\"explore\"]}"));
 for (auto invalid: {"", "{}", "{\"task\":\"choose-quest-clue\",\"options\":[\"explore\",\"inspect\"]}",
   "{\"task\":\"choose-quest-clue\",\"options\":[\"inspect\",\"explore\"],\"journal\":\"secret\"}"})
     assert(!canonical(invalid));
 assert(wire("A")=="inspect");
 assert(wire("B")=="explore");
 for(auto invalid: {"C","A\n"," B","explore","AB",""})assert(wire(invalid).empty());
 assert(!canonical(std::string(packet)+" "));
 std::cout << "PASS: exact native quest input; only A/B map to two fixed wire tokens\n";
}
