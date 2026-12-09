UUID = nextnamaz@nextnamaz.com
ZIP = $(UUID).shell-extension.zip

.PHONY: install pack test clean

install: pack
	gnome-extensions install --force $(ZIP)
	@echo "Installed. Log out and back in, then: gnome-extensions enable $(UUID)"

pack:
	gnome-extensions pack --force --extra-source=nextnamaz.js --extra-source=icons .

test:
	gjs -m tests/nextnamaz.test.js

clean:
	rm -f $(ZIP)
