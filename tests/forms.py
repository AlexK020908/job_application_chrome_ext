"""Offline form checks. Run with Python, Playwright and installed Chrome."""
from pathlib import Path
from playwright.sync_api import sync_playwright

source = (Path(__file__).resolve().parents[1] / "popup.js").read_text(encoding="utf8")
fill = source[source.index("async function applyFields"):]
profile = dict(first="Sam", last="Test", company="Example", phone="12345",
               email="sam@example.org", linkedin="https://example.org/sam",
               github="https://example.org/git", city="Ottawa", state="Ontario",
               location="Ottawa, Ontario", address1="123 Sample", school="Example U")
resume = dict(name="test.pdf", type="application/pdf", base64="YWJj")

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    page = browser.new_page()
    page.set_default_timeout(2000)
    page.route("**/*", lambda route: route.fulfill(content_type="text/html", body="<body></body>"))

    def check(site, host, html, expected):
        page.goto("https://" + host + "/apply")
        page.set_content(html + """
          <input type=file name=cover_letter>
          <label>Sponsorship<input required></label>
          <input type=checkbox id=consent>
          <form><input name=email id=login><input type=password></form>
          <button id=submit onclick="window.sent=true">Submit</button>""")
        result = page.evaluate(fill, {"profile": profile})
        print(result)
        assert result.startswith(site)
        for selector, value in expected.items():
            assert page.input_value(selector) == value, selector
        assert not page.input_value("#login")
        assert not page.input_value("label input[required]")
        assert not page.is_checked("#consent")
        assert not page.evaluate("Boolean(window.sent)")
        assert "Résumé sent" in page.evaluate(fill, {"resume": resume})
        assert page.eval_on_selector("#file", "e=>e.files[0].name") == "test.pdf"
        assert not page.input_value("[name=cover_letter]")
        assert "manually" in page.evaluate(fill, {"resume": resume})
        assert "Filled 0 fields" in page.evaluate(fill, {"profile": profile})

    check("Workday", "example.wd5.myworkdayjobs.com", """
      <input id=f data-automation-id="legalNameSection_firstName">
      <input id=a data-automation-id="addressSection_addressLine1">
      <input id=p data-automation-id="phoneNumber" value="keep">
      <button type=button data-automation-id="addressSection_countryRegion" aria-controls=states
        onclick="states.hidden=false">Select One</button>
      <div id=states hidden role=listbox><div role=option onclick="document.querySelector('button').innerText=this.innerText;states.hidden=true">Ontario</div></div>
      <input id=prev data-automation-id="workExperience-1--company">
      <input id=prev2 data-automation-id="workExperience-2--company">
      <div data-automation-id="resumeUpload"><input type=file hidden id=file data-automation-id="file-upload-input-ref"></div>
    """, {"#f":"Sam", "#a":"123 Sample", "#p":"keep", "#prev":"", "#prev2":""})
    assert page.inner_text("button[data-automation-id]") == "Ontario"

    check("Greenhouse", "job-boards.greenhouse.io", """
      <input id=first_name aria-label="Given">
      <input id=l name="job_application[last_name]" aria-label="Family">
      <div class="select__control"><span class="select__placeholder">Search</span>
        <input id=location role=combobox aria-controls=cities oninput="cities.hidden=false">
      </div>
      <div role=listbox hidden id=cities><div role=option onclick="
       document.querySelector('span').className='select__single-value';
       document.querySelector('span').textContent=this.textContent;
       document.querySelector('#location').value='';cities.hidden=true">Ottawa, Ontario</div></div>
      <input type=file id=file name="job_application[resume]" aria-label=Attach>
    """, {"#first_name":"Sam","#l":"Test"})
    assert page.inner_text("span") == profile["location"]

    check("Lever", "jobs.lever.co", """
      <input name=name><input name=org><input name=current_location>
      <input name="urls[LinkedIn]" id=li><input name="urls[GitHub]" id=git>
      <input type=file name=resume id=file aria-label=Attach>
    """, {"[name=name]":"Sam Test","[name=org]":"Example","#li":profile["linkedin"],
          "#git":profile["github"],"[name=current_location]":profile["location"]})
    page.set_content("""
      <label>Are you currently authorized to work in the U.S.?<input></label>
      <label>Will you now or in the future require visa sponsorship to work in the United States?
        <select><option value="">Choose</option><option>Yes</option></select></label>
      <label>Will you require sponsorship to work in Canada?<input></label>
      <label>Expected annual salary<input></label>
      <label>Desired hourly rate<input type=number></label>
      <label>Earliest start date<input type=date></label>
      <label>Undergraduate GPA<input></label><label>GPA<input></label>
      <fieldset><legend>Are you willing to relocate?</legend>
        <label><input type=radio name=rel>Yes</label><label><input type=radio name=rel>No</label>
      </fieldset>
      <label>Previous work experience<textarea></textarea></label>""")
    answers = dict(workCountry="United States", sponsor="Yes", salary="25",
                   start="2030-04-01", undergradGpa="3.5", relocate="Yes", experience="Example")
    page.evaluate(fill, {"profile": answers})
    values = page.locator('input,select').evaluate_all('els=>els.map(e=>e.value)')
    assert values[:8] == ["", "Yes", "", "", "25", "2030-04-01", "3.5", ""]
    assert page.locator('input[type=radio]').first.is_checked()
    assert page.input_value('textarea') == "Example"
    page.goto("https://job-boards.greenhouse.io/example/jobs/1")
    page.set_content("""
      <input id=phone><input id=start-year--0 type=number><input id=end-year--0 type=number>
      <input id=start-year--1 type=number>
      <input id=resume type=file><input id=cover_letter type=file>
      <div role=group aria-labelledby=heading><span id=heading>Transcript*</span>
        <label>Attach<input hidden type=file id=custom></label></div>""")
    choices = {"school--0":"Example University", "degree--0":"Master's Degree",
               "discipline--0":"Computer Science", "start-month--0":"September",
               "end-month--0":"December", "country":"United States +1",
               "candidate-location":"Boston, Massachusetts, United States"}
    page.evaluate("""choices=>Object.entries(choices).forEach(([id,text])=>{
      const div=document.createElement('div')
      div.className='select__control'
      div.innerHTML='<span class="select__placeholder">Select...</span><input role="combobox"><div hidden role="listbox"><div role="option"></div></div>'
      const [span,input,list]=div.children
      input.id=id
      list.id='list-'+id
      input.onmouseup=()=>{input.setAttribute('aria-controls',list.id);list.hidden=false}
      list.firstChild.textContent=text
      list.firstChild.onclick=()=>{span.textContent=text;span.className='select__single-value';list.hidden=true;input.value=''}
      document.body.append(div)
    })""", choices)
    details = dict(school=choices["school--0"], degree=choices["degree--0"],
                   major=choices["discipline--0"], educationStart="2025-09",
                   graduation="2029-12", phoneCountry="United States", location=choices["candidate-location"])
    page.evaluate(fill, {"profile": details})
    assert page.locator(".select__single-value").all_text_contents() == list(choices.values())
    assert page.input_value("#start-year--0") == "2025"
    assert page.input_value("#end-year--0") == "2029"
    assert page.input_value("#start-year--1") == ""
    assert not page.input_value("#custom")
    doc = dict(resume, name="academic.pdf")
    assert "Transcript sent" in page.evaluate(fill, {"transcript": doc})
    assert page.input_value("#custom").endswith("academic.pdf")
    assert not page.input_value("#resume") and not page.input_value("#cover_letter")
    assert "manually" in page.evaluate(fill, {"transcript": doc})
    page.set_content("""
      <label>How did you hear about Example? <select><option value="">Choose</option>
        <option value="social">Online - LinkedIn – Specify whether job post, employee post, or direct message</option></select></label>
      <label>Please share additional detail for each option you selected above<input></label>
      <label>Are you legally authorized to work in the United States?<input></label>
      <label>Will you now, or in the future, require sponsorship for employment visa status (e.g. H1B status)?<input></label>
      <label>Do you have any outstanding offers or deadlines?<input></label>
      <label>Please list your current or most recent GPA:<input></label>
      <label>Please specify the GPA scale:<input></label>""")
    screening = dict(source="LinkedIn", sourceDetail="Sample post", workCountry="United States",
                     authorized="No", sponsor="Yes", offers="Yes", recentGpa="3.25", gpaScale="4.0")
    page.evaluate(fill, {"profile": screening})
    assert page.locator('input,select').evaluate_all('els=>els.map(e=>e.value)') == [
        "social", "Sample post", "No", "Yes", "Yes", "3.25", "4.0"]
    page.goto("https://jobs.ashbyhq.com/example/application")
    page.set_content("""
      <fieldset><label>Do you require US visa sponsorship?*</label>
        <label><input type=checkbox>No</label><label><input type=checkbox>Yes</label>
        <label><input type=checkbox>I'm already on an H1B or I'm a Canadian Citizen</label>
      </fieldset>
      <label>Your GitHub URL*<input id=github></label>
      <label>What are you most proud of building? Feel free to share a link or demo.*<input id=project></label>
      <fieldset><label>Do you have a location preference?*</label>
        <label><input type=checkbox>NYC</label><label><input type=checkbox>SF</label>
        <label><input type=checkbox>Either works</label>
      </fieldset><input type=checkbox id=consent>""")
    prefs = dict(github=profile["github"], officeChoice="SF", sponsor="Yes", workCountry="United States")
    page.evaluate(fill, {"profile": prefs})
    assert page.input_value("#github") == prefs["github"]
    assert page.input_value("#project") == ""
    assert page.locator(":checked").count() == 1 and page.get_by_label("SF").is_checked()
    prefs.update(officeChoice="NYC", github="https://example.org/other")
    page.evaluate(fill, {"profile": prefs})
    assert page.locator(":checked").count() == 1 and page.get_by_label("SF").is_checked()
    assert page.input_value("#github") == profile["github"]
    page.goto("https://job-boards.greenhouse.io/example/jobs/2")
    page.set_content("""
      <div class="demographic--container">
        <label for="survey">Gender</label>
        <div class="select__control"><span class="select__placeholder">Select...</span>
          <input id="survey" role="combobox" aria-controls="answers" onmouseup="answers.hidden=false">
        </div>
        <div hidden role="listbox" id="answers">
          <div role="option" onclick="document.querySelector('span').className='select__single-value';
             document.querySelector('span').textContent=this.textContent;answers.hidden=true">Prefer not to say</div>
        </div>
      </div>
      <label>Gender<input id=outside></label>""")
    page.evaluate(fill, {"profile": {}})
    assert page.inner_text("span") == "Select..."
    page.evaluate(fill, {"profile": {"diGender": "I don't wish to answer"}})
    assert page.inner_text("span") == "Prefer not to say"
    assert not page.input_value("#outside")
    page.set_content("""
      <button type=button class=add-another-button onclick="window.wrong=true">Add another</button>
      <div class=education--container>
       <button type=button class=add-another-button id=add>Add another</button>
      </div>
      <script>
      let rows=0
      const add=document.getElementById('add')
      add.onclick=()=>{
        const row=document.createElement('div')
        row.className='education--form'
        const index=rows++
        row.innerHTML='<input type=number id=start-year--'+index+'>'
        for(const key of ['school','degree']){
          const control=document.createElement('div')
          control.className='select__control'
          control.innerHTML='<span class=select__placeholder>Select</span><input role=combobox><div hidden role=listbox><div role=option></div></div>'
          const [span,input,list]=control.children
          input.id=key+'--'+index
          list.id='list-'+input.id
          input.setAttribute('aria-controls',list.id)
          input.oninput=()=>{list.hidden=false;list.firstChild.textContent=input.value}
          list.firstChild.onclick=()=>{
            span.textContent=input.value;span.className='select__single-value';input.value='';list.hidden=true
          }
          row.append(control)
        }
        add.before(row)
      }
      add.click()
      </script>""")
    schools = dict(school="First College", degree="Masters", educationStart="2025-09",
                   school2="Second College", degree2="Bachelors", educationStart2="2021-09")
    page.evaluate(fill, {"profile": schools})
    page.evaluate(fill, {"profile": schools})
    assert page.locator('.education--form').count() == 2 and not page.evaluate("Boolean(window.wrong)")
    assert page.locator('.select__single-value').all_text_contents() == [
        "First College", "Masters", "Second College", "Bachelors"]
    assert page.input_value('#start-year--0') == "2025"
    assert page.input_value('#start-year--1') == "2021"
    page.goto("https://jobs.ashbyhq.com/example/intern")
    page.set_content('''
      <div data-field-path="_systemfield_education_history">
        <button id="add" type="button">+ Add Education</button>
      </div>
      <script>
      const add=document.getElementById('add')
      let id=0
      function combo(box, format){
        const input=document.createElement('input')
        input.setAttribute('role','combobox')
        box.append(input)
        input.oninput=()=>{
          const list=document.createElement('div')
          list.id='results'+id++
          input.setAttribute('aria-controls',list.id)
          input.setAttribute('aria-expanded','true')
          const opt=document.createElement('div')
          opt.setAttribute('role','option')
          const title=format(input.value)
          opt.innerText=title
          opt.onclick=()=>{
            input.value=title.split(String.fromCharCode(10))[0]
            input.setAttribute('aria-expanded','false')
            list.remove()
          }
          list.append(opt)
          document.body.append(list)
        }
      }
      add.onclick=()=>{
        const box=document.createElement('div')
        box.className='ashby-application-form-input-education-entry'
        combo(box,v=>v+String.fromCharCode(10)+'Country')
        box.insertAdjacentHTML('beforeend','<input id="row'+id+'-degree">')
        add.before(box)
      }
      add.click()
      for(const label of ['Location','Field of Study in Undergraduate degree','Field of Study in Postgraduate degree','Year of Graduation']){
        const box=document.createElement('fieldset')
        box.innerHTML='<legend>'+label+'</legend>'
        combo(box,v=>label.startsWith('Field')?'STEM (Engineering, Computer Science)':v)
        document.body.append(box)
      }
      </script>''')
    page.locator('input[id$="-degree"]').fill("Masters")
    sample=dict(schools, location='Example City', major='Computer Science', major2='Computer Science', graduation='2028-06')
    for _ in range(2):
        page.evaluate(fill, {'profile':sample})
        assert page.locator('input').evaluate_all('els=>els.map(e=>e.value)') == [
            'First College','Masters','Second College','Bachelors','Example City',
            'STEM (Engineering, Computer Science)','STEM (Engineering, Computer Science)','2028']
    browser.close()
    print("All platform checks passed.")

