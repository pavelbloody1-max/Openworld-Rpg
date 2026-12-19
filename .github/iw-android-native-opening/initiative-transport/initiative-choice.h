#pragma once
#include <string>
#include <string_view>

namespace initiative_choice {
inline constexpr std::string_view packet=R"({"event":"npc-initiative","options":["quiet","ask-promise"]})";
inline bool canonical(std::string_view input) { return input==packet; }
inline std::string wire(std::string_view choice) {
    if(choice=="A")return "quiet";
    if(choice=="B")return "ask-promise";
    return {};
}
}
