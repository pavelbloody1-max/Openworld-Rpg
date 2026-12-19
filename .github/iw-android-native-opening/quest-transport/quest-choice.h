#pragma once
#include <string>
#include <string_view>

namespace quest_choice {
inline constexpr std::string_view packet=R"({"task":"choose-quest-clue","options":["inspect","explore"]})";
inline bool canonical(std::string_view input) { return input==packet; }
inline std::string wire(std::string_view choice) {
    if(choice=="A")return "inspect";
    if(choice=="B")return "explore";
    return {};
}
}
