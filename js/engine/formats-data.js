// Made by tools/build.js from src/engine/formats.json. Edit that file, not this one.
export default {
  "schema": 1,
  "updated": "2026-10-27",
  "notice": "Prepdraw is an independent practice tool, not affiliated with or endorsed by UIL, the NSDA or TFA.",
  "unverifiedText": "Unverified, check your league's rules",
  "localText": "Tournaments can set their own rules. Check the invitation for the one you are entering.",
  "sources": {
    "uil-ccr": {
      "title": "UIL Constitution and Contest Rules, Speech and Debate, Sections 1004 and 1005",
      "label": "UIL rules, Sections 1004 and 1005",
      "publisher": "University Interscholastic League",
      "url": "https://www.uiltexas.org/policy/constitution/academics/speech-debate",
      "version": "Online edition, linked as the 2026-2027 Constitution and Contest Rules",
      "read": "2026-10-27T04:01:15Z",
      "checked": "2026-10-27T04:09:11Z"
    },
    "uil-criteria-informative": {
      "title": "Criteria for Evaluating Informative Speakers",
      "label": "UIL informative criteria",
      "publisher": "University Interscholastic League",
      "url": "https://www.uiltexas.org/speech/extemp/criteria-for-evaluating-informative-speakers",
      "version": "Undated web page",
      "read": "2026-10-27T04:01:31Z",
      "checked": "2026-10-27T04:09:47Z"
    },
    "uil-criteria-persuasive": {
      "title": "Criteria for Evaluating Persuasive Speakers",
      "label": "UIL persuasive criteria",
      "publisher": "University Interscholastic League",
      "url": "https://www.uiltexas.org/speech/extemp/criteria-for-evaluating-persuasive-speakers",
      "version": "Undated web page",
      "read": "2026-10-27T04:01:31Z",
      "checked": "2026-10-27T04:09:48Z"
    },
    "nsda-manual": {
      "title": "High School Unified Manual, Extemporaneous Speaking (USX, IX)",
      "label": "NSDA Unified Manual 2026-2027",
      "publisher": "National Speech and Debate Association",
      "url": "https://docs.google.com/document/d/1hq7-DE6ls2ryVtOttxR4BNpRdP7xUbBr0M3SMYefek8/edit",
      "landing": "https://www.speechanddebate.org/high-school-unified-manual/",
      "version": "2026-2027 High School Unified Manual, Version 2027.1.2",
      "read": "2026-10-27T04:02:33Z",
      "checked": "2026-10-27T04:09:27Z"
    },
    "tfa-constitution": {
      "title": "TFA Constitution and Contest Rules, Extemporaneous Speaking",
      "label": "TFA Constitution 2026-2027",
      "publisher": "Texas Forensic Association",
      "url": "https://docs.google.com/document/d/14F0q0qDvhaVr8bEPhpaCG1sJQJfNOpT_Ycl5wmqC7kg/edit",
      "landing": "https://texasforensicassociation.com/constitution/",
      "version": "2026-2027 Season, Amended October 2026",
      "read": "2026-10-27T04:03:34Z",
      "checked": "2026-10-27T04:09:33Z"
    }
  },
  "presets": [
    {
      "id": "uil-informative",
      "name": "UIL Informative Speaking",
      "league": "UIL",
      "event": "Extemporaneous Informative Speaking",
      "ballotVariant": "informative",
      "source": "uil-ccr",
      "section": "Section 1004",
      "status": "verified",
      "rules": {
        "draw": {
          "value": 5,
          "status": "verified",
          "quote": "Contestants draw five topics, select one and have thirty minutes to prepare an informative speech on the topic."
        },
        "choose": {
          "value": 1,
          "status": "verified",
          "quote": "Contestants draw five topics, select one and have thirty minutes to prepare an informative speech on the topic."
        },
        "prepSeconds": {
          "value": 1800,
          "status": "verified",
          "quote": "Contestants draw five topics, select one and have thirty minutes to prepare an informative speech on the topic."
        },
        "speechMaxSeconds": {
          "value": 420,
          "status": "verified",
          "quote": "Informative speeches shall not be longer than seven minutes. There shall be no minimum time."
        },
        "overtime": {
          "value": {
            "mode": "finish-sentence",
            "graceSeconds": 0
          },
          "text": "No grace period. At 7:00 you may finish only the sentence you are speaking.",
          "status": "verified",
          "quote": "The speaker may complete only the sentence that is in progress without disqualification, after the allotted time has expired."
        },
        "notes": {
          "value": "one-card",
          "text": "One notecard, no larger than 3x5 inches, if you want it.",
          "status": "verified",
          "quote": "A speaker is allowed to use one notecard, but not required to do so. If used, the notecard shall be no larger than 3x5” when delivering the speech."
        },
        "prepDevices": {
          "value": "offline-only",
          "text": "Laptops and other retrieval devices only with every wired and wireless connection off. No phones or smartwatches in the prep room.",
          "status": "verified",
          "quote": "The use of laptop and other electronic retrieval devices by competitors in UIL Extemporaneous Speaking is allowed so long as wired or wireless connections are disabled and remain disabled throughout the contest. Cell phones, smartphones and smartwatches are prohibited in the preparation room."
        },
        "timeSignals": {
          "value": null,
          "text": "Sections 1004 and 1005 do not set time signals.",
          "status": "unverified",
          "quote": null
        }
      }
    },
    {
      "id": "uil-persuasive",
      "name": "UIL Persuasive Speaking",
      "league": "UIL",
      "event": "Extemporaneous Persuasive Speaking",
      "ballotVariant": "persuasive",
      "source": "uil-ccr",
      "section": "Section 1005",
      "status": "verified",
      "rules": {
        "draw": {
          "value": 5,
          "status": "verified",
          "quote": "Contestants draw five topics, select one and have thirty minutes to prepare a persuasive speech on the topic."
        },
        "choose": {
          "value": 1,
          "status": "verified",
          "quote": "Contestants draw five topics, select one and have thirty minutes to prepare a persuasive speech on the topic."
        },
        "prepSeconds": {
          "value": 1800,
          "status": "verified",
          "quote": "Contestants draw five topics, select one and have thirty minutes to prepare a persuasive speech on the topic."
        },
        "speechMaxSeconds": {
          "value": 420,
          "status": "verified",
          "quote": "Persuasive speeches shall not be longer than seven minutes. There shall be no minimum time."
        },
        "overtime": {
          "value": {
            "mode": "finish-sentence",
            "graceSeconds": 0
          },
          "text": "No grace period. At 7:00 you may finish only the sentence you are speaking.",
          "status": "verified",
          "quote": "The speaker may complete only the sentence in progress without disqualification, after the allotted time has expired."
        },
        "notes": {
          "value": "one-card",
          "text": "One notecard, no larger than 3x5 inches, if you want it.",
          "status": "verified",
          "quote": "A speaker is allowed to use one notecard, but not required to do so. If used, the notecard shall be no larger than 3x5” when delivering the speech."
        },
        "prepDevices": {
          "value": "offline-only",
          "text": "Laptops and other retrieval devices only with every wired and wireless connection off. No phones or smartwatches in the prep room.",
          "status": "verified",
          "quote": "The use of laptop and other electronic retrieval devices by competitors in UIL Extemporaneous Speaking is allowed so long as wired or wireless connections are disabled and remain disabled throughout the contest. Cell phones, smartphones and smartwatches are prohibited in the preparation room."
        },
        "timeSignals": {
          "value": null,
          "text": "Sections 1004 and 1005 do not set time signals.",
          "status": "unverified",
          "quote": null
        }
      }
    },
    {
      "id": "nsda-usx",
      "name": "NSDA United States Extemp",
      "league": "NSDA",
      "event": "United States Extemporaneous Speaking (USX)",
      "ballotVariant": "informative",
      "source": "nsda-manual",
      "section": "Extemporaneous Speaking (USX, IX)",
      "status": "verified",
      "rules": {
        "division": {
          "value": "united-states",
          "text": "Questions on United States domestic and foreign policy.",
          "status": "verified",
          "quote": "United States Division: Questions will cover U.S. domestic and U.S. foreign policy."
        },
        "draw": {
          "value": 3,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one."
        },
        "choose": {
          "value": 1,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one."
        },
        "prepSeconds": {
          "value": 1800,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one."
        },
        "speechMaxSeconds": {
          "value": 420,
          "status": "verified",
          "quote": "The time limit in both Extemporaneous Speaking events is seven minutes with a 30-second “grace period."
        },
        "overtime": {
          "value": {
            "mode": "grace",
            "graceSeconds": 30
          },
          "text": "A 30-second grace period after 7:00. Past 7:30 you may not be ranked first.",
          "status": "verified",
          "quote": "Should a student go beyond the grace period, the student may not be ranked 1st."
        },
        "notes": {
          "value": "none",
          "text": "No notes while speaking. A district may pilot one 4x6 inch card written during prep.",
          "status": "verified",
          "quote": "Contestants may make notes during the preparation time, but the use of notes, cards, briefs or other aids is prohibited during the speech."
        },
        "prepDevices": {
          "value": "internet-by-default",
          "text": "Internet research in prep is allowed under the current guidelines, which the National Tournament uses. A district may choose the previous guidelines, which ban the internet in prep.",
          "status": "verified",
          "quote": "If a district tournament does not state otherwise, these guidelines will govern their contest. Districts may choose to use the Previous Guidelines for Use of Internet-Enabled Devices in Extemporaneous Speaking provided they notify their district 60 days in advance."
        },
        "timeSignals": {
          "value": "self-timing",
          "text": "No set schedule of time signals. Timing yourself is allowed and encouraged at the National Tournament.",
          "status": "verified",
          "quote": "Competitors are permitted to time themselves and are encouraged to do so. Time signals will not be grounds for protest."
        }
      }
    },
    {
      "id": "nsda-ix",
      "name": "NSDA International Extemp",
      "league": "NSDA",
      "event": "International Extemporaneous Speaking (IX)",
      "ballotVariant": "informative",
      "source": "nsda-manual",
      "section": "Extemporaneous Speaking (USX, IX)",
      "status": "verified",
      "rules": {
        "division": {
          "value": "international",
          "text": "Questions on the domestic affairs of other countries and the foreign affairs of all countries.",
          "status": "verified",
          "quote": "International Division: Questions will cover the domestic affairs of foreign countries and the foreign affairs of all countries, including the United States."
        },
        "draw": {
          "value": 3,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one."
        },
        "choose": {
          "value": 1,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one."
        },
        "prepSeconds": {
          "value": 1800,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker draws three questions and chooses one."
        },
        "speechMaxSeconds": {
          "value": 420,
          "status": "verified",
          "quote": "The time limit in both Extemporaneous Speaking events is seven minutes with a 30-second “grace period."
        },
        "overtime": {
          "value": {
            "mode": "grace",
            "graceSeconds": 30
          },
          "text": "A 30-second grace period after 7:00. Past 7:30 you may not be ranked first.",
          "status": "verified",
          "quote": "Should a student go beyond the grace period, the student may not be ranked 1st."
        },
        "notes": {
          "value": "none",
          "text": "No notes while speaking. A district may pilot one 4x6 inch card written during prep.",
          "status": "verified",
          "quote": "Contestants may make notes during the preparation time, but the use of notes, cards, briefs or other aids is prohibited during the speech."
        },
        "prepDevices": {
          "value": "internet-by-default",
          "text": "Internet research in prep is allowed under the current guidelines, which the National Tournament uses. A district may choose the previous guidelines, which ban the internet in prep.",
          "status": "verified",
          "quote": "If a district tournament does not state otherwise, these guidelines will govern their contest. Districts may choose to use the Previous Guidelines for Use of Internet-Enabled Devices in Extemporaneous Speaking provided they notify their district 60 days in advance."
        },
        "timeSignals": {
          "value": "self-timing",
          "text": "No set schedule of time signals. Timing yourself is allowed and encouraged at the National Tournament.",
          "status": "verified",
          "quote": "Competitors are permitted to time themselves and are encouraged to do so. Time signals will not be grounds for protest."
        }
      }
    },
    {
      "id": "tfa-usx",
      "name": "TFA United States Extemp",
      "league": "TFA",
      "event": "United States Extemporaneous Speaking",
      "ballotVariant": "informative",
      "source": "tfa-constitution",
      "section": "Extemporaneous Speaking",
      "status": "verified",
      "rules": {
        "division": {
          "value": "united-states",
          "text": "The United States division.",
          "status": "verified",
          "quote": "Divisions: There shall be two divisions: United States and International."
        },
        "draw": {
          "value": 3,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others."
        },
        "choose": {
          "value": 1,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others."
        },
        "prepSeconds": {
          "value": 1800,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others."
        },
        "speechMaxSeconds": {
          "value": 420,
          "status": "verified",
          "quote": "Time limit is seven minutes maximum with a thirty-second grace period."
        },
        "overtime": {
          "value": {
            "mode": "grace",
            "graceSeconds": 30
          },
          "text": "A 30-second grace period after 7:00. Past 7:30 the judge may not rank you first.",
          "status": "verified",
          "quote": "Overtime violators SHALL NOT be ranked first in the round by the judge."
        },
        "notes": {
          "value": "varies",
          "text": "One note card in preliminary rounds of qualifying tournaments only. None in elimination rounds and none at the State Tournament.",
          "status": "verified",
          "quote": "A note card may be used in preliminary rounds of Invitational Qualifying Tournaments but is NOT permitted in any elimination rounds of these tournaments."
        },
        "prepDevices": {
          "value": "internet-allowed",
          "text": "Laptops, tablets or phones may retrieve information online, with no communication with anyone outside the round and no AI.",
          "status": "verified",
          "quote": "The use of electronic devices (i.e. laptops, tablets or phones) by the competitors may be used during draw to retrieve information online or saved onto a storage device with the following provisions:"
        },
        "timeSignals": {
          "value": null,
          "text": "The extemp rules set no time signals.",
          "status": "not-stated",
          "quote": null
        }
      }
    },
    {
      "id": "tfa-ix",
      "name": "TFA International Extemp",
      "league": "TFA",
      "event": "International Extemporaneous Speaking",
      "ballotVariant": "informative",
      "source": "tfa-constitution",
      "section": "Extemporaneous Speaking",
      "status": "verified",
      "rules": {
        "division": {
          "value": "international",
          "text": "The International division.",
          "status": "verified",
          "quote": "Divisions: There shall be two divisions: United States and International."
        },
        "draw": {
          "value": 3,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others."
        },
        "choose": {
          "value": 1,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others."
        },
        "prepSeconds": {
          "value": 1800,
          "status": "verified",
          "quote": "Thirty minutes before the contest is to begin, the first speaker shall draw three topics, choose one, and return the others."
        },
        "speechMaxSeconds": {
          "value": 420,
          "status": "verified",
          "quote": "Time limit is seven minutes maximum with a thirty-second grace period."
        },
        "overtime": {
          "value": {
            "mode": "grace",
            "graceSeconds": 30
          },
          "text": "A 30-second grace period after 7:00. Past 7:30 the judge may not rank you first.",
          "status": "verified",
          "quote": "Overtime violators SHALL NOT be ranked first in the round by the judge."
        },
        "notes": {
          "value": "varies",
          "text": "One note card in preliminary rounds of qualifying tournaments only. None in elimination rounds and none at the State Tournament.",
          "status": "verified",
          "quote": "A note card may be used in preliminary rounds of Invitational Qualifying Tournaments but is NOT permitted in any elimination rounds of these tournaments."
        },
        "prepDevices": {
          "value": "internet-allowed",
          "text": "Laptops, tablets or phones may retrieve information online, with no communication with anyone outside the round and no AI.",
          "status": "verified",
          "quote": "The use of electronic devices (i.e. laptops, tablets or phones) by the competitors may be used during draw to retrieve information online or saved onto a storage device with the following provisions:"
        },
        "timeSignals": {
          "value": null,
          "text": "The extemp rules set no time signals.",
          "status": "not-stated",
          "quote": null
        }
      }
    }
  ],
  "custom": {
    "id": "custom",
    "name": "Custom",
    "text": "Your own numbers. Nothing here is a league rule.",
    "defaults": {
      "draw": 3,
      "choose": 1,
      "prepSeconds": 1800,
      "speechMaxSeconds": 420,
      "graceSeconds": 0
    },
    "limits": {
      "draw": [
        1,
        10
      ],
      "choose": [
        1,
        1
      ],
      "prepSeconds": [
        60,
        3600
      ],
      "speechMaxSeconds": [
        60,
        1200
      ],
      "graceSeconds": [
        0,
        120
      ]
    }
  },
  "practice": {
    "label": "Practice cues written for Prepdraw. They are not rules.",
    "decision": {
      "seconds": 60,
      "text": "A practice cue to choose your topic within a minute. No rule we read sets one."
    },
    "prepReferenceSeconds": 1800,
    "prepCues": [
      {
        "id": "prep-answer",
        "atSeconds": 300,
        "label": "Answer chosen and three points named"
      },
      {
        "id": "prep-points",
        "atSeconds": 720,
        "label": "Points drafted with sources"
      },
      {
        "id": "prep-frame",
        "atSeconds": 1320,
        "label": "Intro and conclusion written"
      },
      {
        "id": "prep-run",
        "atSeconds": 1620,
        "label": "Stand and run it once"
      }
    ],
    "speechSignals": {
      "label": "Practice signals, not every league gives them",
      "remainingSeconds": [
        360,
        300,
        240,
        180,
        120,
        60,
        30,
        0
      ]
    }
  },
  "ballot": {
    "scale": {
      "min": 1,
      "max": 5
    },
    "scaleNote": "UIL judges rank, they do not score; this scale is Prepdraw's own.",
    "rankQuote": "At the end of the round, performers are ranked in order of the quality of the presentations: Best is first, second best is second, and so on.",
    "weightQuote": "The following criteria are of equal importance in evaluating the speaker:",
    "sources": {
      "informative": "uil-criteria-informative",
      "persuasive": "uil-criteria-persuasive"
    },
    "status": "verified",
    "categories": [
      {
        "id": "analysis",
        "group": "Analysis and Content",
        "label": "Analysis and Content",
        "questions": {
          "informative": [
            "Did the speaker answer the question?",
            "Was the content informative?",
            "Was there sufficient use of logic, facts, examples, and/or expert opinion?",
            "Was the information adequately documented?",
            "Was the information pertinent to the specific topic?"
          ],
          "persuasive": [
            "Did the speaker answer the question?",
            "Was the content persuasive?",
            "Was there sufficient use of logic, facts, examples, and/or expert opinion?",
            "Was the information adequately documented?",
            "Was the information pertinent to the specific topic?"
          ]
        }
      },
      {
        "id": "introduction",
        "group": "Organization",
        "label": "Introduction",
        "questions": {
          "informative": [
            "Did the speaker get attention?",
            "Was the topic clearly stated?",
            "Did the speaker preview and give focus to the key ideas?"
          ],
          "persuasive": [
            "Did the speaker get attention?",
            "Was the topic clearly stated?",
            "Did the speaker preview and give focus to the key ideas?"
          ]
        }
      },
      {
        "id": "body",
        "group": "Organization",
        "label": "Body",
        "questions": {
          "informative": [
            "Were divisions clear and appropriate to the topic?",
            "Did the speaker make effective use of signposting, internal summaries, and transitions?",
            "Was adequate time devoted to each division within the 7 minute time limit?",
            "Was there a logical progression of ideas?"
          ],
          "persuasive": [
            "Were divisions clear and appropriate to the topic?",
            "Did the speaker make effective use of signposting, internal summaries, and transitions?",
            "Was adequate time devoted to each division within the 7 minute time limit?",
            "Was there a logical progression of ideas?"
          ]
        }
      },
      {
        "id": "conclusion",
        "group": "Organization",
        "label": "Conclusion",
        "questions": {
          "informative": [
            "Did the speaker tie the speech together?",
            "Was the answer to the question clear?",
            "Was there a note of finality?"
          ],
          "persuasive": [
            "Did the speaker tie the speech together?",
            "Was the answer to the question clear?",
            "Was there a note of finality?"
          ]
        }
      },
      {
        "id": "language",
        "group": "Delivery",
        "label": "Language Style",
        "questions": {
          "informative": [
            "Was the language suitable to informing the audience?",
            "Was the language precise, grammatically correct, and vivid?",
            "Was the delivery natural and spontaneous?",
            "Did it reinforce the ideas of the speech?"
          ],
          "persuasive": [
            "Was the language suitable to persuading the audience?",
            "Was the language precise, grammatically correct, and vivid?",
            "Was the delivery natural and spontaneous?",
            "Did it reinforce the ideas of the speech?"
          ]
        }
      },
      {
        "id": "vocal",
        "group": "Delivery",
        "label": "Vocal Delivery",
        "questions": {
          "informative": [
            "Was enunciation clear?",
            "Was volume appropriate?",
            "Was there sufficient variety in rate, pause, and pitch?"
          ],
          "persuasive": [
            "Was enunciation clear?",
            "Was volume appropriate?",
            "Was there sufficient variety in rate, pause, and pitch?"
          ]
        }
      },
      {
        "id": "physical",
        "group": "Delivery",
        "label": "Physical Delivery",
        "questions": {
          "informative": [
            "Did the speaker exhibit poise and confidence?",
            "Were gestures varied, movement motivated, and eye contact direct?",
            "If note card was used, was it an unobtrusive part of the delivery?"
          ],
          "persuasive": [
            "Did the speaker exhibit poise and confidence?",
            "Were gestures varied, movement motivated, and eye contact direct?",
            "If note card was used, was it an unobtrusive part of the delivery?"
          ]
        }
      }
    ]
  },
  "topicSources": [
    {
      "title": "UIL September practice extemp topics",
      "url": "https://www.uiltexas.org/speech/extemp/September-practice-extemp-topics",
      "checked": "2026-10-27T04:12:17Z"
    },
    {
      "title": "UIL October practice extemp topics",
      "url": "https://www.uiltexas.org/speech/extemp/october-practice-extemp-topics",
      "checked": "2026-10-27T04:12:19Z"
    },
    {
      "title": "NCFCA weekly extemp practice questions",
      "url": "https://ncfca.org/news/weekly-extemp-practice-questions/",
      "checked": "2026-10-27T04:11:02Z"
    }
  ]
};
