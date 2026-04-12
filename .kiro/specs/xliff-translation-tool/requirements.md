# Requirements Document

## Introduction

This document defines the requirements for an XLIFF Translation Tool — a command-line application that parses XLIFF (XML Localization Interchange File Format) files and translates their translatable content into a specified target language using a locally running LLM model. The tool reads source-language segments from an XLIFF file, sends them to a local LLM for translation, and writes the translated segments back into a valid XLIFF file.

## Glossary

- **XLIFF_File**: An XML document conforming to the XLIFF 1.2 or 2.0/2.1 specification, containing translatable text segments organized into translation units.
- **Translation_Unit**: A single translatable segment within an XLIFF_File, consisting of a source element and a target element.
- **Source_Segment**: The original text content within a `<source>` element of a Translation_Unit that is to be translated.
- **Target_Segment**: The translated text content placed within a `<target>` element of a Translation_Unit after translation.
- **Local_LLM**: A large language model running on the user's local machine via LM Studio, accessible through a local OpenAI-compatible HTTP API endpoint (`/v1/chat/completions`).
- **Parser**: The component responsible for reading and interpreting XLIFF_File XML structure into an internal representation.
- **Pretty_Printer**: The component responsible for serializing the internal representation back into a valid XLIFF_File.
- **Translation_Engine**: The component responsible for communicating with the Local_LLM to obtain translations for Source_Segments.
- **CLI**: The command-line interface through which users invoke the tool and provide arguments such as input file path, target language, and LLM endpoint.
- **Context_File**: A user-provided text file that describes the domain or subject matter of the content being translated, used to guide the Local_LLM toward more accurate and contextually appropriate translations.
- **Duplicate_Group**: A set of Translation_Units within an XLIFF_File that share identical Source_Segment text.

## Requirements

### Requirement 1: Parse XLIFF Files

**User Story:** As a translator, I want the tool to parse XLIFF files, so that translatable segments can be extracted for translation.

#### Acceptance Criteria

1. WHEN a valid XLIFF_File is provided, THE Parser SHALL parse the XLIFF_File into a list of Translation_Units preserving all XML attributes and non-translatable elements.
2. WHEN an XLIFF_File contains both XLIFF 1.2 and XLIFF 2.0/2.1 namespace declarations, THE Parser SHALL detect the version and parse accordingly.
3. IF an invalid or malformed XML file is provided, THEN THE Parser SHALL return a descriptive error message indicating the location and nature of the XML error.
4. IF a file that is valid XML but not a recognized XLIFF format is provided, THEN THE Parser SHALL return an error message stating the file is not a supported XLIFF version.
5. THE Pretty_Printer SHALL serialize the internal representation back into a valid XLIFF_File that preserves the original XML structure, namespaces, and non-translatable content.
6. FOR ALL valid XLIFF_Files, parsing then pretty-printing then parsing SHALL produce an equivalent internal representation (round-trip property).

### Requirement 2: Translate Segments via Local LLM

**User Story:** As a translator, I want the tool to translate source segments using a local LLM, so that I can produce translations without relying on cloud services.

#### Acceptance Criteria

1. WHEN a Source_Segment and a target language are provided, THE Translation_Engine SHALL send a translation prompt to the Local_LLM and return the translated text.
2. THE Translation_Engine SHALL include the source language, target language, and Source_Segment text in each translation prompt sent to the Local_LLM.
3. WHEN the Local_LLM returns a response, THE Translation_Engine SHALL extract only the translated text from the response, excluding any preamble or explanation added by the Local_LLM.
4. IF the Local_LLM endpoint is unreachable, THEN THE Translation_Engine SHALL return an error message stating the endpoint is not available and include the endpoint URL attempted.
5. IF the Local_LLM returns an empty or malformed response, THEN THE Translation_Engine SHALL retry the request up to 3 times before returning an error for that segment.

### Requirement 3: Produce Translated XLIFF Output

**User Story:** As a translator, I want the tool to write translated content back into a valid XLIFF file, so that I can use the output in my localization workflow.

#### Acceptance Criteria

1. WHEN all Translation_Units have been translated, THE CLI SHALL write an output XLIFF_File with each Target_Segment populated with the translated text.
2. THE CLI SHALL preserve all original XML attributes, comments, and processing instructions from the input XLIFF_File in the output XLIFF_File.
3. WHEN a Translation_Unit already contains a Target_Segment in the input file, THE CLI SHALL overwrite the existing Target_Segment with the new translation.
4. THE CLI SHALL set the `target-language` attribute in the output XLIFF_File header to match the user-specified target language.
5. IF translation fails for a specific Translation_Unit, THEN THE CLI SHALL leave the Target_Segment empty for that unit and log a warning identifying the untranslated unit.

### Requirement 4: Command-Line Interface

**User Story:** As a developer, I want to invoke the tool from the command line with clear arguments, so that I can integrate it into scripts and automation pipelines.

#### Acceptance Criteria

1. THE CLI SHALL accept a required `--input` argument specifying the path to the input XLIFF_File.
2. THE CLI SHALL accept a required `--target-language` argument specifying the BCP 47 language code for the target language.
3. THE CLI SHALL accept an optional `--output` argument specifying the path for the output XLIFF_File; WHEN `--output` is not provided, THE CLI SHALL write the output to `<input_filename>_translated.<ext>`.
4. THE CLI SHALL accept an optional `--endpoint` argument specifying the Local_LLM HTTP API URL; WHEN `--endpoint` is not provided, THE CLI SHALL default to `http://localhost:1234/v1/chat/completions`.
5. THE CLI SHALL accept an optional `--model` argument specifying the Local_LLM model name to use for translation.
6. IF a required argument is missing, THEN THE CLI SHALL display a usage message listing all arguments with descriptions and exit with a non-zero exit code.
7. IF the input file path does not exist or is not readable, THEN THE CLI SHALL display an error message stating the file cannot be found or read and exit with a non-zero exit code.

### Requirement 5: Translation Progress Reporting

**User Story:** As a translator, I want to see progress while the tool is translating, so that I know how far along the process is and whether it is still running.

#### Acceptance Criteria

1. WHILE translation is in progress, THE CLI SHALL display the number of completed Translation_Units out of the total count (e.g., "Translating segment 5 of 120").
2. WHEN all Translation_Units have been translated, THE CLI SHALL display a summary including the total number of segments translated, the number of segments that failed, and the output file path.
3. WHEN translation begins, THE CLI SHALL display the detected XLIFF version, source language, target language, and total number of Translation_Units.

### Requirement 6: Inline Markup Preservation

**User Story:** As a translator, I want inline markup within XLIFF segments to be preserved during translation, so that formatting and placeholders are not lost.

#### Acceptance Criteria

1. WHEN a Source_Segment contains inline XLIFF elements (such as `<bpt>`, `<ept>`, `<ph>`, `<x/>`, `<g>`, `<mrk>`), THE Translation_Engine SHALL instruct the Local_LLM to preserve those elements in the translated output.
2. WHEN the Local_LLM response is missing inline elements that were present in the Source_Segment, THE Translation_Engine SHALL log a warning identifying the Translation_Unit and the missing elements.

### Requirement 7: Domain Context File

**User Story:** As a translator, I want to provide a context file describing the domain of the content being translated, so that the LLM produces more accurate translations suited to the subject matter.

#### Acceptance Criteria

1. THE CLI SHALL accept an optional `--context` argument specifying the path to a Context_File.
2. WHEN a Context_File is provided, THE Translation_Engine SHALL include the contents of the Context_File in each translation prompt sent to the Local_LLM.
3. WHEN a Context_File is provided, THE CLI SHALL display the path of the Context_File in the translation summary shown at the start of translation.
4. IF the Context_File path does not exist or is not readable, THEN THE CLI SHALL display an error message stating the context file cannot be found or read and exit with a non-zero exit code.
5. IF the Context_File is empty, THEN THE CLI SHALL log a warning stating the context file is empty and proceed with translation without domain context.

### Requirement 8: Duplicate Source Segment Deduplication

**User Story:** As a translator, I want all translation units with identical source text to be translated once and have the same translation applied to each occurrence, so that translations are consistent and LLM calls are minimized.

#### Acceptance Criteria

1. WHEN the Parser produces a list of Translation_Units, THE Translation_Engine SHALL identify all Duplicate_Groups by grouping Translation_Units with identical Source_Segment text.
2. WHEN a Duplicate_Group is identified, THE Translation_Engine SHALL translate the shared Source_Segment text exactly once and apply the resulting Target_Segment to every Translation_Unit in that Duplicate_Group.
3. WHILE translation is in progress, THE CLI SHALL report progress based on the number of unique Source_Segments rather than the total number of Translation_Units (e.g., "Translating unique segment 3 of 80 (120 total units)").
4. WHEN all Translation_Units have been translated, THE CLI SHALL include the count of unique Source_Segments and the total Translation_Unit count in the completion summary.
5. THE Translation_Engine SHALL preserve per-unit inline markup differences: IF two Translation_Units share the same Source_Segment text but contain different inline elements, THEN THE Translation_Engine SHALL treat them as separate segments and translate each independently.
