"""The fixed vocabulary of the app: disciplines, intensities and movements.

This is code rather than database content on purpose. Every movement has a 3D
figure in the frontend, and every discipline has its own colour, so a new one
needs a code change anyway. The database starts empty.
"""

from typing import Literal, TypedDict

Discipline = Literal["cardio", "strength", "flexibility", "balance", "recovery"]
Intensity = Literal["low", "moderate", "high"]
Status = Literal["planned", "done", "skipped"]

DISCIPLINES: dict[str, str] = {
    "cardio": "Cardio",
    "strength": "Strength",
    "flexibility": "Flexibility",
    "balance": "Balance",
    "recovery": "Recovery",
}
INTENSITIES = ("low", "moderate", "high")
STATUSES = ("planned", "done", "skipped")


class Movement(TypedDict):
    name: str
    discipline: str
    minutes: int
    intensity: str
    cues: list[str]
    works: str
    steps: list[str]
    easier: str
    harder: str


MOVEMENTS: dict[str, Movement] = {
    "walk": {
        "name": "Walk", "discipline": "cardio", "minutes": 30, "intensity": "low",
        "cues": ["Look ahead, not down.", "Let your arms swing.", "Pick a pace where you can still talk."],
        "works": "Legs and heart",
        "steps": [
            "Stand tall with your shoulders loose.",
            "Step from heel to toe.",
            "Swing the opposite arm with each step.",
            "Speed up until your breathing deepens.",
        ],
        "easier": "Take a flat route and stop when you like.",
        "harder": "Add a hill, or walk the last five minutes fast.",
    },
    "run": {
        "name": "Run", "discipline": "cardio", "minutes": 25, "intensity": "high",
        "cues": ["Start slower than you want to.", "Land softly under your hips.", "Relax your shoulders and hands."],
        "works": "Legs, heart and lungs",
        "steps": [
            "Walk briskly for a few minutes first.",
            "Take short, quick steps.",
            "Keep your elbows bent and your hands loose.",
            "Slow to a walk before you stop.",
        ],
        "easier": "Swap between one minute running and two minutes walking.",
        "harder": "Hold the same pace for longer before you go faster.",
    },
    "cycle": {
        "name": "Cycle", "discipline": "cardio", "minutes": 35, "intensity": "moderate",
        "cues": ["Keep a light grip.", "Push through the whole circle.", "Shift down before the hill."],
        "works": "Thighs, hips and heart",
        "steps": [
            "Set the saddle so your knee stays slightly bent at the bottom.",
            "Hold the bars lightly.",
            "Pedal in smooth circles.",
            "Keep an easy gear and a quick rhythm.",
        ],
        "easier": "Use a flat route or a light setting on an indoor bike.",
        "harder": "Add short climbs with easy pedalling between them.",
    },
    "star_jump": {
        "name": "Star jumps", "discipline": "cardio", "minutes": 10, "intensity": "high",
        "cues": ["Land with soft knees.", "Reach all the way up.", "Step instead of jumping if your knees complain."],
        "works": "Whole body and heart",
        "steps": [
            "Stand with your feet together and arms down.",
            "Jump your feet apart as your arms go up.",
            "Land with soft knees.",
            "Jump back to the start.",
        ],
        "easier": "Step one foot out at a time instead of jumping.",
        "harder": "Work for 40 seconds and rest for 20.",
    },
    "squat": {
        "name": "Squats", "discipline": "strength", "minutes": 15, "intensity": "moderate",
        "cues": ["Sit back as if to a chair.", "Keep your heels down.", "Knees follow your toes."],
        "works": "Thighs and hips",
        "steps": [
            "Stand with your feet about shoulder width apart.",
            "Push your hips back and bend your knees.",
            "Go as low as you can with your heels down.",
            "Press through your feet to stand.",
        ],
        "easier": "Sit down to a chair and stand up again.",
        "harder": "Pause for two seconds at the bottom.",
    },
    "lunge": {
        "name": "Lunges", "discipline": "strength", "minutes": 15, "intensity": "moderate",
        "cues": ["Take a long step.", "Lower straight down.", "Push up through the front heel."],
        "works": "Thighs, hips and balance",
        "steps": [
            "Stand tall with your hands on your hips.",
            "Take a long step forward.",
            "Lower until both knees are bent.",
            "Push back up, then change legs.",
        ],
        "easier": "Hold a wall and lower only halfway.",
        "harder": "Hold a weight in each hand.",
    },
    "press_up": {
        "name": "Press-ups", "discipline": "strength", "minutes": 10, "intensity": "high",
        "cues": ["Hold one line from head to heels.", "Lower with control.", "Drop to your knees to make it easier."],
        "works": "Chest, shoulders and arms",
        "steps": [
            "Put your hands on the floor, just wider than your shoulders.",
            "Make one straight line from head to heels.",
            "Bend your elbows to lower your chest.",
            "Push the floor away.",
        ],
        "easier": "Put your hands on a wall or a table edge.",
        "harder": "Take three seconds to lower.",
    },
    "side_stretch": {
        "name": "Side stretch", "discipline": "flexibility", "minutes": 10, "intensity": "low",
        "cues": ["Grow tall before you lean.", "Breathe into the open side.", "Stop before it hurts."],
        "works": "Sides and back",
        "steps": [
            "Stand with your feet apart.",
            "Reach one arm up and over.",
            "Lean until you feel your side open.",
            "Come back up and change sides.",
        ],
        "easier": "Do it sitting on a chair.",
        "harder": "Hold each side for five slow breaths.",
    },
    "toe_reach": {
        "name": "Toe reach", "discipline": "flexibility", "minutes": 10, "intensity": "low",
        "cues": ["Fold from the hips.", "Keep a soft bend in the knees.", "Let your head hang."],
        "works": "Backs of the legs",
        "steps": [
            "Stand with your feet hip width apart.",
            "Reach up, then fold forward from the hips.",
            "Let your arms and head hang.",
            "Roll up slowly.",
        ],
        "easier": "Rest your hands on your shins or a chair.",
        "harder": "Stay folded for five slow breaths.",
    },
    "tree": {
        "name": "Tree pose", "discipline": "balance", "minutes": 10, "intensity": "low",
        "cues": ["Fix your eyes on one spot.", "Press foot and leg together.", "Keep a wall within reach."],
        "works": "Ankles, hips and focus",
        "steps": [
            "Stand on one leg.",
            "Rest the other foot on your calf or inner thigh, never on the knee.",
            "Raise your arms when you feel steady.",
            "Change legs.",
        ],
        "easier": "Keep your toes on the floor and a hand on a wall.",
        "harder": "Look up, or close your eyes near a wall.",
    },
    "heel_raise": {
        "name": "Heel raises", "discipline": "balance", "minutes": 10, "intensity": "low",
        "cues": ["Rise slowly.", "Pause at the top.", "Lower slower than you rose."],
        "works": "Calves and ankles",
        "steps": [
            "Stand with your feet hip width apart.",
            "Rise onto the balls of your feet.",
            "Pause at the top.",
            "Lower slowly.",
        ],
        "easier": "Hold the back of a chair.",
        "harder": "Do it on one leg.",
    },
    "breathe": {
        "name": "Breathing", "discipline": "recovery", "minutes": 5, "intensity": "low",
        "cues": ["Sit tall and comfortable.", "Breathe in for four.", "Breathe out for six."],
        "works": "Rest and recovery",
        "steps": [
            "Sit somewhere comfortable.",
            "Let your shoulders drop.",
            "Breathe in through your nose for four.",
            "Breathe out slowly for six.",
        ],
        "easier": "Breathe at your own pace and just notice it.",
        "harder": "Stay for ten minutes.",
    },
}
