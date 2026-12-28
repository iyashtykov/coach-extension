// Examples for the Virtual Coach API: https://codio.github.io/client/codioIDE.coachBot.html
// Everything is inside one function, so nothing leaks into the global scope of the IDE.
(function (codioIDE) {
  const coach = codioIDE.coachBot
  const { USER, ASSISTANT } = coach.MESSAGE_ROLES

  // Models for the "LLM proxy" button. The provider must be enabled in the course (LLMs tab).
  // GPT-5 and newer fail here: the Coach sends `max_tokens`, they accept only `max_completion_tokens`.
  const PROXY_MODELS = {
    openai: 'gpt-4.1-mini',
    anthropic: 'claude-haiku-4-5'
  }
  const HISTORY_LIMIT = 20 // messages sent to the LLM by "What should I do next?"

  const TUTOR_PROMPT = `You are a programming tutor talking to a student.
Answer in 2-4 short sentences and use markdown for code.
Explain and give hints, but never write the full solution.`

  // ---------- helpers ----------

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

  // input() is rejected with "Cancelled" when the user leaves it ("Show help topics").
  // The Coach already shows the menu then, so there is nothing to report.
  const ignoreCancel = (callback) => async (params) => {
    try {
      await callback(params)
    } catch (error) {
      if (error?.message !== 'Cancelled') {
        throw error // the Coach prints the error and shows the menu
      }
    }
  }

  const addMenuItem = (id, name, callback) => coach.register(id, name, ignoreCancel(callback))
  const addButton = (name, callback) => coach.showButton(name, ignoreCancel(callback))

  // Returns the answer text, or null when there is no answer to work with:
  // another request replaced this one, or a streamed request failed.
  const ask = async (data, options = {}) => {
    let outcome
    try {
      const { result } = await coach.ask(data, options, (done) => {
        outcome = outcome || done
      })
      return result ?? null
    } catch (error) {
      if (outcome?.interrupted) {
        return null
      }
      if (options.stream === false) {
        throw error
      }
      coach.showMenu() // a streamed request has already printed its error in the chat
      return null
    }
  }

  // The open guide page and files as one text block for a prompt.
  const describeContext = ({ guidesPage, files }) => {
    const code = files.map(({ path, content }) => `<file path="${path}">\n${content}\n</file>`)
    return `<assignment>\n${guidesPage.content}\n</assignment>\n${code.join('\n')}`
  }

  // ---------- 1. onErrorState, showTooltip, open with params, input with default text ----------

  let lastError = ''

  // Feedback of code tests can be HTML (format 3): keep only its text.
  const toPlainText = (text, format) =>
    format === 3 ? new DOMParser().parseFromString(text, 'text/html').body.textContent : text

  codioIDE.onErrorState((isError, error, format) => {
    lastError = isError && error ? toPlainText(error, format).trim() : ''
    if (!lastError) {
      coach.hideTooltip()
      return
    }
    coach.showTooltip('Coach extension can explain this error', () => {
      coach.hideTooltip()
      coach.open({ id: 'ext-explain-error', params: { error: lastError } })
    })
  })

  addMenuItem('ext-explain-error', 'Explain the last error', async (params) => {
    let error = params?.error
    if (error) {
      coach.write(error, USER) // came from the tooltip: show what is being explained
    } else {
      error = await coach.input('Check the error text and send it', lastError)
    }
    const context = await coach.getContext()
    await ask({
      systemPrompt: TUTOR_PROMPT,
      userPrompt: `Explain what causes this error.\n<error>\n${error}\n</error>\n${describeContext(context)}`
    })
  })

  // ---------- 2. getContext, preventMenu, a dialogue in `messages` ----------

  addMenuItem('ext-explain-code', 'Explain my code', async () => {
    const context = await coach.getContext()
    if (!context.files.length) {
      coach.write('Open a file first, then try again.')
      coach.showMenu()
      return
    }

    // The API does not keep the dialogue: every request must contain all its messages.
    const messages = []
    const send = async (content) => {
      messages.push({ role: USER, content })
      // preventMenu: the follow-up buttons replace the menu
      const answer = await ask({ systemPrompt: TUTOR_PROMPT, messages }, { preventMenu: true })
      if (!answer) {
        return
      }
      messages.push({ role: ASSISTANT, content: answer })
      addButton('Explain it simpler', () => send('Explain it simpler, without technical terms.'))
      addButton('Ask about it', async () => send(await coach.input('What is not clear?')))
    }
    await send(`Explain what this code does.\n${describeContext(context)}`)
  })

  // ---------- 3. input, modelSettings ----------

  addMenuItem('ext-ask', 'Ask about this page', async () => {
    const question = await coach.input('What do you want to know about this page?')
    const { guidesPage } = await coach.getContext()
    await ask(
      {
        systemPrompt: TUTOR_PROMPT,
        userPrompt: `<assignment>\n${guidesPage.content}\n</assignment>\nQuestion: ${question}`
      },
      { modelSettings: { maxTokens: 500, temperature: 0.2 } }
    )
  })

  // ---------- 4. getHistory ----------

  // ask() needs messages that start with USER and alternate, but the history can break both rules.
  const toDialogue = (history) => {
    const dialogue = []
    history.forEach(({ role, content }) => {
      const text = content?.trim()
      const last = dialogue[dialogue.length - 1]
      if (!text || (!last && role !== USER)) {
        return
      }
      if (last?.role === role) {
        last.content += `\n\n${text}`
      } else {
        dialogue.push({ role, content: text })
      }
    })
    return dialogue
  }

  addMenuItem('ext-next-step', 'What should I do next?', async () => {
    const history = await coach.getHistory()
    const question = { role: USER, content: 'Based on our chat, what should I do next?' }
    await ask({
      systemPrompt: TUTOR_PROMPT,
      messages: toDialogue([...history.slice(-HISTORY_LIMIT), question])
    })
  })

  // ---------- 5. stream: false, the answer is used by the code ----------

  addMenuItem('ext-quiz', 'Quiz me on this page', async () => {
    const context = await coach.getContext()
    coach.showThinkingAnimation() // a hidden request shows nothing by itself
    let answer
    try {
      answer = await ask(
        {
          systemPrompt: `Write one multiple choice question about the programming topic of the assignment.
Return only JSON: {"question": "...", "options": ["...", "...", "..."], "correct": 0, "why": "..."}
"correct" is the index of the only right option. Do not reveal how to solve the assignment.`,
          userPrompt: describeContext(context)
        },
        { stream: false }
      )
    } finally {
      coach.hideThinkingAnimation()
    }
    if (!answer) {
      return
    }

    let quiz
    try {
      // the model can wrap JSON in a markdown code block
      quiz = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1))
    } catch {
      throw new Error('The model did not return a valid question, try again')
    }
    coach.write(quiz.question)
    quiz.options.forEach((option, index) => {
      addButton(option, () => {
        coach.write(`${index === quiz.correct ? 'Correct!' : 'Not quite.'} ${quiz.why}`)
        coach.showMenu()
      })
    })
  })

  // ---------- 6. Chat elements without the LLM ----------

  addMenuItem('ext-ui', 'Chat elements (no LLM)', () => {
    addButton('Thinking animation', async () => {
      coach.showThinkingAnimation()
      await sleep(2000)
      coach.hideThinkingAnimation()
      coach.write('Done thinking.')
      coach.showMenu()
    })

    addButton('Stream a text', async () => {
      const stream = await coach.writeStream()
      for (const word of 'This **markdown** text is written word by word.'.split(' ')) {
        stream.write(`${word} `)
        await sleep(150)
      }
      stream.end()
      coach.showMenu()
    })

    addButton('Input with default text', async () => {
      const text = await coach.input('Change the text or send it as is', 'default text')
      coach.write(`You sent: ${text}`)
      coach.showMenu()
    })

    addButton('Nested buttons', () => {
      addButton('Level 2', () => {
        addButton('Level 3', () => {
          coach.write('This is the last level.')
          coach.showMenu()
        })
      })
    })

    addButton('Error in a callback', () => {
      throw new Error('this is how the Coach shows an error from an extension')
    })
  })

  // ---------- 7. LLM proxy: own API keys of the organization ----------

  addMenuItem('ext-llm-proxy', 'LLM proxy', async () => {
    const providers = await coach.getLlmProxyDetails()
    if (!providers.length) {
      coach.write('No LLM providers are enabled in this course (LLMs tab).')
      coach.showMenu()
      return
    }

    addButton('Show providers', () => {
      // `key` gives access to the paid LLM: never print it to the chat or the console
      providers.forEach(({ provider, endpoint, key }) => {
        coach.write(`${provider}: ${endpoint}, key ${key ? 'is set' : 'is missing'}`)
      })
      coach.showMenu()
    })

    Object.entries(PROXY_MODELS).forEach(([provider, model]) => {
      if (!providers.some((item) => item.provider.toLowerCase() === provider)) {
        return
      }
      addButton(`Ask ${provider} (${model})`, async () => {
        const question = await coach.input('What do you want to ask?')
        // endpoint and key are not needed here: Codio takes them from the course
        await ask(
          { systemPrompt: TUTOR_PROMPT, userPrompt: question },
          { proxy: { provider, model } }
        )
      })
    })
  })
})(window.codioIDE)
