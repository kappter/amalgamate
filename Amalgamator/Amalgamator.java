import java.util.*;
import java.io.*;

public class Amalgamator {
    static HashMap<String, String> concepts = new HashMap<>();
    static Scanner input = new Scanner(System.in);
    static Random random = new Random();

    // loads the term (key) and definition (value) from each CSV row.
    static void loadCSV() throws IOException {
        try (Scanner file = new Scanner(new File("concepts.csv"), "UTF-8")) {
            if (file.hasNextLine()) file.nextLine(); // Skip header
            while (file.hasNextLine()) {
                String[] row = file.nextLine().split(",", 2);
                if (row.length == 2)
                    concepts.put(row[0].trim().toLowerCase(Locale.ROOT), row[1].trim());
            }
        }
    }

    // pick a random key, avoiding the other side and the previous term.
    static String randomTerm(String other, String previous) {
        ArrayList<String> keys = new ArrayList<>(concepts.keySet());
        keys.remove(other);
        keys.remove(previous);
        if (keys.isEmpty()) {
            if (previous != null && concepts.containsKey(previous)
                    && !previous.equals(other)) return previous;
            return null;
        }
        return keys.get(random.nextInt(keys.size()));
    }

    // get() to display the definition associated with a key.
    static void showPair(String left, String right) {
        System.out.println("\n=============================================");
        System.out.println("THE AMALGAMATOR | " + concepts.size() + " concepts");
        System.out.println("=============================================");
        System.out.println("LEFT: " + (left == null ? "(empty)" :
                left + "\n" + concepts.get(left)));
        System.out.println("\n                  +\n");
        System.out.println("RIGHT: " + (right == null ? "(empty)" :
                right + "\n" + concepts.get(right)));
        System.out.println("---------------------------------------------");
        System.out.println("L: Left | R: Right | ENTER: Both");
        System.out.println("S: Search | A: Add | D: Delete | Q: Quit");
        System.out.print("Selection: ");
    }

    static String ask(String prompt) {
        System.out.print(prompt);
        return input.hasNextLine() ? input.nextLine().trim() : "";
    }

    static String askTerm() {
        return ask("Term: ").toLowerCase(Locale.ROOT);
    }

    public static void main(String[] args) throws IOException {
        loadCSV();
        String left = randomTerm(null, null);
        String right = randomTerm(left, null);

        while (true) {
            showPair(left, right);
            if (!input.hasNextLine()) break;
            String choice = input.nextLine().trim().toLowerCase(Locale.ROOT);

            switch (choice) {
                case "l":
                    left = randomTerm(right, left);
                    break;
                case "r":
                    right = randomTerm(left, right);
                    break;
                case "":
                    left = randomTerm(null, left);
                    right = randomTerm(left, right);
                    break;
                case "s":
                    String search = askTerm();
                    System.out.println(concepts.getOrDefault(search, "Term not found."));
                    break;
                case "a":
                    String term = askTerm();
                    if (term.isEmpty()) break;
                    if (concepts.containsKey(term)) {
                        System.out.println("That term already exists.");
                        break;
                    }
                    String definition = ask("Definition: ");
                    if (!definition.isEmpty()) {
                        concepts.put(term, definition);
                        System.out.println("Added: " + term);
                    }
                    break;
                case "d":
                    String delete = askTerm();
		    // kind of like arraylists
                    if (concepts.remove(delete) != null)
                        System.out.println("Deleted: " + delete);
                    else
                        System.out.println("Term not found.");
                    if (!concepts.containsKey(left)) left = randomTerm(right, null);
                    if (!concepts.containsKey(right)) right = randomTerm(left, null);
                    break;
                case "q":
                    return;
                default:
                    System.out.println("Unknown selection.");
            }

            // Fill empty sides when the collection grows again.
            if (left == null) left = randomTerm(right, null);
            if (right == null) right = randomTerm(left, null);
        }
    }
}
