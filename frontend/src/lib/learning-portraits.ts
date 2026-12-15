export const PORTRAIT_IDS = ["george-boole", "ada-lovelace"] as const;

export const LEARNING_PORTRAITS = {
  "george-boole": {
    name: "George Boole",
    src: "/lesson-portraits/george-boole.jpg",
    source: "https://commons.wikimedia.org/wiki/File:Portrait_of_Boole.jpg",
    credit: "AIP Emilio Segrè Visual Archives",
    rights: "Public domain",
  },
  "ada-lovelace": {
    name: "Ada Lovelace",
    src: "/lesson-portraits/ada-lovelace.jpg",
    source: "https://commons.wikimedia.org/wiki/File:Ada_Lovelace_portrait.jpg",
    credit: "Attributed to Alfred Edward Chalon",
    rights: "Public domain",
  },
} satisfies Record<(typeof PORTRAIT_IDS)[number], { name: string; src: string; source: string; credit: string; rights: string }>;
